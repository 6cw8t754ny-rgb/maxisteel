"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { InvoicePenawaranBlocks } from "@/components/modal/invoice-penawaran-blocks";
import { PoBahanPanel } from "@/components/modal/po-bahan-panel";
import { PenawaranDokumenRingkas } from "@/components/penawaran/penawaran-dokumen-ringkas";
import { SuratJalanPanel } from "@/components/penawaran/surat-jalan-panel";
import { AuthorHint } from "@/components/auth/author-hint";
import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import { MoneyInput } from "@/components/ui/money-input";
import { useProtectedAction } from "@/hooks/use-protected-action";
import type {
  InvoicePenawaran,
  Pekerjaan,
  PembayaranPenawaran,
  SuratJalan,
  SuratJalanItem,
} from "@/lib/database.types";
import { formatCurrency, formatDate, parseNumberId, todayLocalISO } from "@/lib/format";
import {
  labelJenisPembayaran,
  nextNomorCicilanPembayaran,
  nomorUrutCicilanPembayaran,
  OPSI_JENIS_PEMBAYARAN,
  ringkasanKeuanganPenawaran,
} from "@/lib/penawaran";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export type SuratJalanWithItems = SuratJalan & { items: SuratJalanItem[] };

type Props = {
  penawaranId: string;
  penawaranNomor: string;
  penawaranNama: string;
  nilaiTotal: number;
  jumlahHarga?: number;
  diskon?: number;
  kontraktorNama: string;
  alamatProyek: string;
  initialPembayaran?: PembayaranPenawaran[];
  initialInvoices?: InvoicePenawaran[];
  /** @deprecated pakai initialInvoices */
  initialInvoice?: InvoicePenawaran | null;
  initialSuratJalan?: SuratJalanWithItems[];
  initialPekerjaan?: Pekerjaan[];
};

export function PenawaranKeuanganPanel({
  penawaranId,
  penawaranNomor,
  penawaranNama,
  nilaiTotal,
  jumlahHarga: jumlahHargaProp = 0,
  diskon: diskonProp = 0,
  kontraktorNama,
  alamatProyek,
  initialPembayaran = [],
  initialInvoices,
  initialInvoice = null,
  initialSuratJalan = [],
  initialPekerjaan = [],
}: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const runProtected = useProtectedAction();
  const { auditInsert, canDelete, canSeeAuthor } = useEditAuth();
  const [nilai, setNilai] = useState(nilaiTotal);
  const [jumlahHarga, setJumlahHarga] = useState(jumlahHargaProp);
  const [diskon, setDiskon] = useState(diskonProp);
  const [pembayaran, setPembayaran] =
    useState<PembayaranPenawaran[]>(initialPembayaran);
  const [authorNames, setAuthorNames] = useState<Record<string, string>>({});
  const [invoices, setInvoices] = useState<InvoicePenawaran[]>(
    () =>
      initialInvoices ??
      (initialInvoice ? [initialInvoice] : []),
  );
  const [error, setError] = useState<string | null>(null);

  const [payForm, setPayForm] = useState({
    jenis: "dp" as PembayaranPenawaran["jenis"],
    jumlah: "",
    tanggal_bayar: todayLocalISO(),
    nomor_bukti: "",
    keterangan: "",
  });
  const [buktiFile, setBuktiFile] = useState<File | null>(null);
  const [buktiPreview, setBuktiPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [suratJalanOpts, setSuratJalanOpts] = useState<
    Pick<SuratJalan, "id" | "nomor" | "tanggal">[]
  >(() =>
    (initialSuratJalan ?? []).map((s) => ({
      id: s.id,
      nomor: s.nomor,
      tanggal: s.tanggal,
    })),
  );

  const load = useCallback(async () => {
    try {
      const [pn, pb, iv, sj] = await Promise.all([
        supabase
          .from("penawaran")
          .select("nilai_total, jumlah_harga, diskon, nomor")
          .eq("id", penawaranId)
          .maybeSingle(),
        supabase
          .from("pembayaran_penawaran")
          .select("*")
          .eq("penawaran_id", penawaranId)
          .order("tanggal_bayar", { ascending: false }),
        supabase
          .from("invoice_penawaran")
          .select("*")
          .eq("penawaran_id", penawaranId)
          .order("tanggal", { ascending: true }),
        supabase
          .from("surat_jalan")
          .select("id, nomor, tanggal")
          .eq("penawaran_id", penawaranId)
          .order("tanggal", { ascending: false }),
      ]);

      if (pn.error) {
        setError(pn.error.message);
        return;
      }
      if (pn.data) {
        setNilai(Number(pn.data.nilai_total) || 0);
        setJumlahHarga(
          Number(pn.data.jumlah_harga) || Number(pn.data.nilai_total) || 0,
        );
        setDiskon(Number(pn.data.diskon) || 0);
      }
      const pays = (pb.data ?? []) as PembayaranPenawaran[];
      setPembayaran(pays);
      const ids = [
        ...new Set(
          pays
            .map((p) => p.created_by)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      if (ids.length > 0) {
        const { data: users } = await supabase
          .from("app_user")
          .select("id, display_name")
          .in("id", ids);
        const map: Record<string, string> = {};
        for (const u of users ?? []) map[u.id] = u.display_name;
        setAuthorNames(map);
      } else {
        setAuthorNames({});
      }
      setInvoices((iv.data ?? []) as InvoicePenawaran[]);
      setSuratJalanOpts(sj.data ?? []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat keuangan");
    }
  }, [supabase, penawaranId]);

  useEffect(() => {
    void load();
    const ch = supabase
      .channel(`modal-keuangan-${penawaranId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "pembayaran_penawaran" },
        () => void load(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "invoice_penawaran" },
        () => void load(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "surat_jalan" },
        () => void load(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [supabase, penawaranId, load]);

  const ringkasan = useMemo(
    () => ringkasanKeuanganPenawaran({ nilai_total: nilai }, pembayaran),
    [nilai, pembayaran],
  );

  async function uploadBukti(file: File): Promise<string> {
    const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${penawaranId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error: uploadErr } = await supabase.storage
      .from("bukti-pembayaran")
      .upload(path, file, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type || "image/jpeg",
      });
    if (uploadErr) throw new Error(uploadErr.message);
    const { data } = supabase.storage.from("bukti-pembayaran").getPublicUrl(path);
    return data.publicUrl;
  }

  function onBuktiSelected(file: File | null) {
    if (buktiPreview) URL.revokeObjectURL(buktiPreview);
    setBuktiFile(file);
    setBuktiPreview(file ? URL.createObjectURL(file) : null);
  }

  async function addPembayaran() {
    setUploading(true);
    try {
      let buktiUrl = "";
      if (buktiFile) {
        if (buktiFile.size > 5 * 1024 * 1024) {
          setError("Ukuran foto/SS maksimal 5 MB.");
          return;
        }
        if (!buktiFile.type.startsWith("image/")) {
          setError("Bukti harus berupa gambar (foto/screenshot).");
          return;
        }
        buktiUrl = await uploadBukti(buktiFile);
      }

      const { error: err } = await supabase.from("pembayaran_penawaran").insert({
        penawaran_id: penawaranId,
        jenis: payForm.jenis,
        jumlah: parseNumberId(payForm.jumlah),
        tanggal_bayar: payForm.tanggal_bayar,
        nomor_bukti: payForm.nomor_bukti.trim(),
        bukti_url: buktiUrl,
        keterangan: payForm.keterangan.trim(),
        ...auditInsert(),
      });
      if (err) {
        setError(err.message);
        return;
      }
      setPayForm({
        jenis: payForm.jenis,
        jumlah: "",
        tanggal_bayar: todayLocalISO(),
        nomor_bukti: "",
        keterangan: "",
      });
      onBuktiSelected(null);
      setError(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengunggah bukti");
    } finally {
      setUploading(false);
    }
  }

  async function removePembayaran(id: string) {
    if (!canDelete) {
      setError("Hanya Pimpinan/Supervisor yang boleh menghapus pembayaran.");
      return;
    }
    const { error: err } = await supabase
      .from("pembayaran_penawaran")
      .delete()
      .eq("id", id);
    if (err) setError(err.message);
    else await load();
  }

  return (
    <div className="space-y-6">
      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-black">
          {error}
        </p>
      ) : null}

      <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-slate-600">Sisa nilai</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums text-black">
              {formatCurrency(ringkasan.sisaTagihan)}
            </p>
          </div>
          <p className="text-xs font-semibold tabular-nums text-black">
            {ringkasan.pctTotalBayar}%
          </p>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-slate-900 transition-all duration-300"
            style={{ width: `${ringkasan.pctTotalBayar}%` }}
            role="progressbar"
            aria-valuenow={ringkasan.pctTotalBayar}
            aria-valuemin={0}
            aria-valuemax={100}
          />
        </div>
        <p className="mt-1.5 text-[11px] leading-snug text-slate-600">
          Total {formatCurrency(ringkasan.nilaiTotal)} · Terbayar{" "}
          {formatCurrency(ringkasan.totalTerbayar)}
          {ringkasan.sisaTagihan === 0 && ringkasan.nilaiTotal > 0
            ? " · Lunas"
            : ""}
          . Sisa turun setelah dicatat di Riwayat pembayaran (bukan hanya buat
          invoice).
        </p>
      </div>

      <PenawaranDokumenRingkas penawaranId={penawaranId} compact />

      <section className="rounded-2xl border bg-white p-5 shadow-sm">
        <h3 className="font-semibold text-black">Pembayaran</h3>
        <div className="mt-3 overflow-x-auto">
          <h4 className="mb-2 text-sm font-semibold text-black">
            Riwayat pembayaran
          </h4>
          {pembayaran.length === 0 ? (
            <p className="text-sm text-slate-600">Belum ada pembayaran.</p>
          ) : (
            <table className="w-full min-w-[560px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2 font-medium">Tanggal masuk</th>
                  <th className="px-3 py-2 font-medium">Jenis / Keterangan</th>
                  <th className="px-3 py-2 font-medium text-right">Jumlah</th>
                  <th className="px-3 py-2 font-medium">Bukti</th>
                  <th className="px-3 py-2 font-medium" />
                </tr>
              </thead>
              <tbody>
                {[...pembayaran]
                  .sort((a, b) => {
                    const byDate = a.tanggal_bayar.localeCompare(b.tanggal_bayar);
                    if (byDate !== 0) return byDate;
                    return a.created_at.localeCompare(b.created_at);
                  })
                  .map((row) => {
                    const urutan = nomorUrutCicilanPembayaran(pembayaran, row.id);
                    return (
                    <tr
                      key={row.id}
                      className="border-b border-slate-100 align-top"
                    >
                      <td className="whitespace-nowrap px-3 py-3 text-black">
                        {formatDate(row.tanggal_bayar)}
                      </td>
                      <td className="max-w-[280px] px-3 py-3 text-black">
                        <p className="font-medium">
                          {labelJenisPembayaran(row.jenis, urutan)}
                        </p>
                        {row.keterangan ? (
                          <p className="mt-0.5 text-xs text-slate-600">
                            {row.keterangan}
                          </p>
                        ) : (
                          <p className="mt-0.5 text-xs text-slate-400">—</p>
                        )}
                        {canSeeAuthor ? (
                          <AuthorHint
                            name={
                              row.created_by
                                ? authorNames[row.created_by]
                                : null
                            }
                            at={row.created_at}
                          />
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-black">
                        {formatCurrency(Number(row.jumlah))}
                      </td>
                      <td className="px-3 py-3">
                        {row.bukti_url ? (
                          <a
                            href={row.bukti_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-block"
                            title="Lihat bukti"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={row.bukti_url}
                              alt="Bukti"
                              className="h-10 w-10 rounded-lg border object-cover"
                            />
                          </a>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right">
                        {canDelete ? (
                          <button
                            type="button"
                            className="text-xs text-rose-700 hover:underline"
                            onClick={() =>
                              runProtected(() => void removePembayaran(row.id))
                            }
                          >
                            Hapus
                          </button>
                        ) : null}
                      </td>
                    </tr>
                    );
                  })}
              </tbody>
            </table>
          )}
        </div>

        <form
          className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            runProtected(() => void addPembayaran());
          }}
        >
          <label className="block text-sm font-medium text-black">
            Jenis
            <select
              className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
              value={payForm.jenis}
              onChange={(e) =>
                setPayForm({
                  ...payForm,
                  jenis: e.target.value as PembayaranPenawaran["jenis"],
                })
              }
            >
              {OPSI_JENIS_PEMBAYARAN.map((opsi) => (
                <option key={opsi.value} value={opsi.value}>
                  {opsi.value === "cicilan_bertahap"
                    ? `Cicilan ${nextNomorCicilanPembayaran(pembayaran)}`
                    : opsi.label}
                </option>
              ))}
            </select>
          </label>
          <MoneyInput
            label="Jumlah (Rp)"
            value={payForm.jumlah}
            onChange={(v) => setPayForm({ ...payForm, jumlah: v })}
            required
          />
          <Field
            label="Tanggal masuk"
            value={payForm.tanggal_bayar}
            onChange={(v) => setPayForm({ ...payForm, tanggal_bayar: v })}
            type="date"
          />
          <div className="space-y-3">
            <Field
              label="No. bukti (opsional)"
              value={payForm.nomor_bukti}
              onChange={(v) => setPayForm({ ...payForm, nomor_bukti: v })}
            />
            <label className="block text-sm font-medium text-black">
              Upload foto / screenshot
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="mt-1 block w-full text-sm file:mr-3 file:rounded-lg file:border file:border-slate-300 file:bg-slate-100 file:px-3 file:py-1.5"
                onChange={(e) => onBuktiSelected(e.target.files?.[0] ?? null)}
              />
            </label>
            {buktiPreview ? (
              <div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={buktiPreview}
                  alt="Preview bukti"
                  className="max-h-36 rounded-xl border object-contain"
                />
                <button
                  type="button"
                  className="mt-2 text-xs text-rose-700 hover:underline"
                  onClick={() => onBuktiSelected(null)}
                >
                  Hapus foto
                </button>
              </div>
            ) : null}
          </div>
          <Field
            label="Keterangan"
            value={payForm.keterangan}
            onChange={(v) => setPayForm({ ...payForm, keterangan: v })}
          />
          <div className="flex items-end">
            <button
              type="submit"
              disabled={uploading}
              className="rounded-xl border border-slate-900 bg-slate-200 px-4 py-2 text-sm text-black disabled:opacity-60"
            >
              {uploading ? "Mengunggah…" : "Tambah pembayaran"}
            </button>
          </div>
        </form>
      </section>

      <InvoicePenawaranBlocks
        penawaranId={penawaranId}
        penawaranNomor={penawaranNomor}
        penawaranNama={penawaranNama}
        nilaiTotal={nilai}
        jumlahHarga={jumlahHarga}
        diskon={diskon}
        kontraktorNama={kontraktorNama}
        alamatProyek={alamatProyek}
        invoices={invoices}
        suratJalanOpts={suratJalanOpts}
        onChange={() => void load()}
        onError={setError}
      />

      <SuratJalanPanel
        penawaranId={penawaranId}
        kontraktorNama={kontraktorNama}
        initialList={initialSuratJalan}
        initialPekerjaan={initialPekerjaan}
      />

      <PoBahanPanel penawaranId={penawaranId} />
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
}) {
  return (
    <label className="block text-sm font-medium text-black">
      {label}
      <input
        type={type}
        className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
