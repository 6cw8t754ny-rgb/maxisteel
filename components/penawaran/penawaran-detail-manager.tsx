"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { InvoicePrintPanel } from "@/components/invoice/invoice-print-panel";
import { PekerjaanListManager } from "@/components/pekerjaan/pekerjaan-list-manager";
import { SuratJalanPanel } from "@/components/penawaran/surat-jalan-panel";
import { MoneyInput } from "@/components/ui/money-input";
import { ProgressBar } from "@/components/ui/progress-bar";
import type {
  InvoicePenawaran,
  PembayaranPenawaran,
  Penawaran,
} from "@/lib/database.types";
import { nextInvoiceNomor } from "@/lib/dokumen-nomor";
import { formatCurrency, formatDate, parseNumberId, todayLocalISO } from "@/lib/format";
import {
  labelJenisPembayaran,
  labelStatusDokumen,
  OPSI_JENIS_PEMBAYARAN,
  persentaseGabunganKeuanganPekerjaan,
  ringkasanKeuanganPenawaran,
} from "@/lib/penawaran";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = {
  lokasiId: string;
  penawaranId: string;
  alamatProyek: string;
  kontraktorNama: string;
  kontraktorId: string;
  initialPenawaran: Penawaran;
  initialPembayaran?: PembayaranPenawaran[];
  initialInvoice?: InvoicePenawaran | null;
  initialSuratJalan?: (import("@/lib/database.types").SuratJalan & {
    items: import("@/lib/database.types").SuratJalanItem[];
  })[];
  initialPekerjaan?: import("@/lib/database.types").Pekerjaan[];
  initialStagesByPekerjaan?: Record<string, import("@/lib/pekerjaan-stages").PekerjaanStages>;
};

export function PenawaranDetailManager({
  lokasiId,
  penawaranId,
  alamatProyek,
  kontraktorNama,
  kontraktorId,
  initialPenawaran,
  initialPembayaran = [],
  initialInvoice = null,
  initialSuratJalan = [],
  initialPekerjaan = [],
  initialStagesByPekerjaan = {},
}: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [penawaran, setPenawaran] = useState<Penawaran>(initialPenawaran);
  const [pembayaran, setPembayaran] = useState<PembayaranPenawaran[]>(initialPembayaran);
  const [invoice, setInvoice] = useState<InvoicePenawaran | null>(initialInvoice);
  const [progressPekerjaan, setProgressPekerjaan] = useState(() => {
    if (initialPekerjaan.length === 0) return 0;
    const sum = initialPekerjaan.reduce(
      (acc, row) => acc + Number(row.persentase_total || 0),
      0,
    );
    return Math.round(sum / initialPekerjaan.length);
  });
  const [jumlahPekerjaan, setJumlahPekerjaan] = useState(initialPekerjaan.length);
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
  const [pdfUploading, setPdfUploading] = useState(false);
  const [invoiceForm, setInvoiceForm] = useState({
    nomor: initialInvoice?.nomor ?? "",
    tanggal: initialInvoice?.tanggal ?? todayLocalISO(),
    nilai: String(initialInvoice?.nilai ?? initialPenawaran.nilai_total ?? 0),
    status: (initialInvoice?.status ?? "draft") as InvoicePenawaran["status"],
    keterangan: initialInvoice?.keterangan ?? "",
  });

  const load = useCallback(async () => {
    try {
      const [pn, pb, iv] = await Promise.all([
        supabase.from("penawaran").select("*").eq("id", penawaranId).maybeSingle(),
        supabase
          .from("pembayaran_penawaran")
          .select("*")
          .eq("penawaran_id", penawaranId)
          .order("tanggal_bayar", { ascending: false }),
        supabase.from("invoice_penawaran").select("*").eq("penawaran_id", penawaranId).maybeSingle(),
      ]);

      if (pn.error) {
        setError(pn.error.message);
        return;
      }
      if (!pn.data) {
        setError("Penawaran tidak ditemukan.");
        return;
      }

      const pnRow = pn.data;
      setPenawaran(pnRow);
      setPembayaran(pb.data ?? []);
      setInvoice(iv.data ?? null);
      if (iv.data) {
        setInvoiceForm({
          nomor: iv.data.nomor,
          tanggal: iv.data.tanggal,
          nilai: String(iv.data.nilai),
          status: iv.data.status,
          keterangan: iv.data.keterangan,
        });
      } else {
        let tanggal = todayLocalISO();
        setInvoiceForm((f) => {
          tanggal = f.tanggal || todayLocalISO();
          return {
            ...f,
            tanggal,
            nilai: String(pnRow.nilai_total ?? 0),
          };
        });
        try {
          const nomor = await nextInvoiceNomor(supabase, tanggal);
          setInvoiceForm((f) => ({ ...f, nomor }));
        } catch {
          /* diisi ulang saat simpan */
        }
      }
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat penawaran");
    }
  }, [supabase, penawaranId]);

  useEffect(() => {
    void load();
    const ch = supabase
      .channel(`penawaran-detail-${penawaranId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "penawaran" }, () => {
        void load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "pembayaran_penawaran" }, () => {
        void load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "invoice_penawaran" }, () => {
        void load();
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [supabase, penawaranId, load]);

  const ringkasan = useMemo(
    () => ringkasanKeuanganPenawaran(penawaran, pembayaran),
    [penawaran, pembayaran],
  );

  const progressGabungan = useMemo(
    () => persentaseGabunganKeuanganPekerjaan(ringkasan.pctTotalBayar, progressPekerjaan),
    [ringkasan.pctTotalBayar, progressPekerjaan],
  );

  const onPekerjaanProgressChange = useCallback(
    (info: { percent: number; count: number }) => {
      setProgressPekerjaan(info.percent);
      setJumlahPekerjaan(info.count);
    },
    [],
  );

  async function uploadPdfPenawaran(file: File) {
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("File penawaran harus berupa PDF.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Ukuran PDF maksimal 10 MB.");
      return;
    }

    setPdfUploading(true);
    try {
      const path = `${penawaranId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.pdf`;
      const { error: uploadErr } = await supabase.storage.from("dokumen-penawaran").upload(path, file, {
        cacheControl: "3600",
        upsert: false,
        contentType: "application/pdf",
      });
      if (uploadErr) throw new Error(uploadErr.message);

      const { data } = supabase.storage.from("dokumen-penawaran").getPublicUrl(path);
      const { error: err } = await supabase
        .from("penawaran")
        .update({ file_pdf: data.publicUrl })
        .eq("id", penawaranId);
      if (err) throw new Error(err.message);
      setError(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengunggah PDF");
    } finally {
      setPdfUploading(false);
    }
  }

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

  async function addPembayaran(e: React.FormEvent) {
    e.preventDefault();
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
    const { error: err } = await supabase.from("pembayaran_penawaran").delete().eq("id", id);
    if (err) setError(err.message);
    else await load();
  }

  async function refreshInvoiceNomor(tanggal: string) {
    if (invoice) return;
    try {
      const nomor = await nextInvoiceNomor(supabase, tanggal);
      setInvoiceForm((f) => ({ ...f, tanggal, nomor }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuat nomor invoice");
      setInvoiceForm((f) => ({ ...f, tanggal }));
    }
  }

  async function saveInvoice(e: React.FormEvent) {
    e.preventDefault();
    if (invoice?.dicetak_at) {
      setError("Invoice sudah dicetak dan terkunci. Buka kunci cetak (pemilik) untuk mengubah.");
      return;
    }
    let nomor = invoiceForm.nomor.trim();
    if (!invoice) {
      try {
        nomor = await nextInvoiceNomor(supabase, invoiceForm.tanggal);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal membuat nomor invoice");
        return;
      }
    }
    const fields = {
      nomor,
      tanggal: invoiceForm.tanggal,
      nilai: parseNumberId(invoiceForm.nilai),
      status: invoiceForm.status,
      keterangan: invoiceForm.keterangan.trim(),
    };

    const { error: err } = invoice
      ? await supabase.from("invoice_penawaran").update(fields).eq("id", invoice.id)
      : await supabase.from("invoice_penawaran").insert({
          ...fields,
          penawaran_id: penawaranId,
        });

    if (err) setError(err.message);
    else await load();
  }

  return (
    <div className="space-y-8">
      <div className="rounded-2xl border bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-black">
              <Link href={`/kontraktor/${kontraktorId}`} className="hover:underline">
                {kontraktorNama}
              </Link>
              <span className="mx-2 text-slate-400">/</span>
              <Link href={`/proyek/${lokasiId}`} className="hover:underline">
                {alamatProyek}
              </Link>
              <span className="mx-2 text-slate-400">/</span>
              <span>{penawaran.nomor || "Penawaran"}</span>
            </p>
            <h2 className="mt-2 text-2xl font-semibold text-black">{penawaran.nama}</h2>
            <p className="mt-1 text-sm text-black">{formatDate(penawaran.tanggal)}</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {penawaran.file_pdf ? (
                <a
                  href={penawaran.file_pdf}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-black hover:border-slate-500"
                >
                  Buka PDF penawaran
                </a>
              ) : (
                <span className="text-sm text-slate-600">Belum ada PDF penawaran</span>
              )}
              <label className="cursor-pointer rounded-xl border border-green-500 bg-green-200 px-3 py-2 text-sm font-medium text-black hover:bg-green-300">
                {pdfUploading ? "Mengunggah…" : penawaran.file_pdf ? "Ganti PDF" : "Upload PDF"}
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  disabled={pdfUploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    e.target.value = "";
                    if (file) void uploadPdfPenawaran(file);
                  }}
                />
              </label>
            </div>
          </div>
          <div className="shrink-0 text-right">
            <p
              className={`text-4xl font-semibold tabular-nums leading-none sm:text-5xl ${
                progressGabungan >= 100 ? "text-green-600" : "text-red-600"
              }`}
            >
              {progressGabungan}%
            </p>
          </div>
        </div>
      </div>

      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-black">
          {error}
        </p>
      ) : null}

      <section className="rounded-2xl border bg-white p-6 shadow-sm">
        <h3 className="font-semibold text-black">Nilai penawaran</h3>
        <p className="mt-1 text-xs text-slate-600">
          Nilai total = jumlah harga jual semua item pekerjaan (otomatis).
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-100 bg-slate-50 px-4 py-3">
            <p className="text-xs font-medium text-slate-600">Nilai total</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-black">
              {formatCurrency(Number(penawaran.nilai_total))}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Diisi lewat harga jual per item di bawah
            </p>
          </div>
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
              {ringkasan.sisaTagihan === 0 && ringkasan.nilaiTotal > 0 ? " · Lunas" : ""}
            </p>
            <div className="mt-2 border-t border-slate-200 pt-2">
              <ProgressBar
                value={progressPekerjaan}
                label={`Pekerjaan · ${jumlahPekerjaan} item`}
                compact
              />
            </div>
          </div>
        </div>

        <div className="mt-6 overflow-x-auto">
          <h4 className="mb-3 text-sm font-semibold text-black">Riwayat pembayaran</h4>
          {pembayaran.length === 0 ? (
            <p className="text-sm text-slate-600">Belum ada pembayaran.</p>
          ) : (
            <table className="w-full min-w-[560px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2 font-medium">Tanggal</th>
                  <th className="px-3 py-2 font-medium">Keterangan</th>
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
                  .map((row) => (
                    <tr key={row.id} className="border-b border-slate-100 align-top">
                      <td className="whitespace-nowrap px-3 py-3 text-black">
                        {formatDate(row.tanggal_bayar)}
                      </td>
                      <td className="max-w-[280px] px-3 py-3 text-black">
                        <p className="font-medium">{labelJenisPembayaran(row.jenis)}</p>
                        {row.keterangan ? (
                          <p className="mt-0.5 text-xs text-slate-600">{row.keterangan}</p>
                        ) : (
                          <p className="mt-0.5 text-xs text-slate-400">—</p>
                        )}
                        {row.nomor_bukti ? (
                          <p className="mt-0.5 text-xs text-slate-500">
                            No. invoice {row.nomor_bukti}
                          </p>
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
                        <button
                          type="button"
                          className="text-xs text-rose-700 hover:underline"
                          onClick={() => removePembayaran(row.id)}
                        >
                          Hapus
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-lg font-semibold text-black">Item pekerjaan</h3>
        <p className="text-sm text-slate-600">
          Progress dari Produksi. Edit harga jual di sini. Modal & margin hanya
          di Dashboard (setelah sandi pemilik).
        </p>
        <PekerjaanListManager
          lokasiId={lokasiId}
          penawaranId={penawaranId}
          alamatProyek={alamatProyek}
          kontraktorNama={kontraktorNama}
          kontraktorId={kontraktorId}
          embedded
          variant="penawaran"
          initialPekerjaan={initialPekerjaan}
          initialStagesByPekerjaan={initialStagesByPekerjaan}
          initialPenawaranFinance={{
            penawaran: initialPenawaran,
            pembayaran: initialPembayaran,
            invoice: initialInvoice,
          }}
          onProgressChange={onPekerjaanProgressChange}
          onHargaJualChange={() => void load()}
        />
      </section>

      <section className="rounded-2xl border bg-white p-6 shadow-sm">
        <h3 className="font-semibold text-black">Pembayaran</h3>
        <form className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={addPembayaran}>
          <label className="block text-sm font-medium text-black">
            Jenis
            <select
              className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
              value={payForm.jenis}
              onChange={(e) =>
                setPayForm({ ...payForm, jenis: e.target.value as PembayaranPenawaran["jenis"] })
              }
            >
              {OPSI_JENIS_PEMBAYARAN.map((opsi) => (
                <option key={opsi.value} value={opsi.value}>
                  {opsi.label}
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
            label="Tanggal bayar"
            value={payForm.tanggal_bayar}
            onChange={(v) => setPayForm({ ...payForm, tanggal_bayar: v })}
            type="date"
          />
          <div className="space-y-3">
            <Field
              label="No. invoice (opsional)"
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
              <span className="mt-1 block text-xs text-slate-600">
                JPG/PNG/WebP, maks. 5 MB
              </span>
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

      <section className="rounded-2xl border bg-white p-6 shadow-sm">
        <h3 className="font-semibold text-black">Invoice</h3>
        {invoice?.dicetak_at ? (
          <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-black">
            Invoice terkunci setelah dicetak. Field di bawah hanya baca; buka kunci
            via panel cetak (sandi pemilik) untuk mengubah.
          </p>
        ) : null}
        <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={saveInvoice}>
          <label className="block text-sm font-medium text-black">
            Nomor invoice
            <input
              readOnly
              value={invoiceForm.nomor || "—"}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-black"
            />
            {!invoice ? (
              <span className="mt-1 block text-xs text-slate-600">
                Otomatis: INV + tahun + bulan + urutan (contoh INV2608001)
              </span>
            ) : null}
          </label>
          <Field
            label="Tanggal"
            value={invoiceForm.tanggal}
            disabled={Boolean(invoice?.dicetak_at)}
            onChange={(v) => {
              if (invoice) setInvoiceForm({ ...invoiceForm, tanggal: v });
              else void refreshInvoiceNomor(v);
            }}
            type="date"
          />
          <MoneyInput
            label="Nilai (Rp)"
            value={invoiceForm.nilai}
            onChange={(v) => {
              if (invoice?.dicetak_at) return;
              setInvoiceForm({ ...invoiceForm, nilai: v });
            }}
          />
          <label className="block text-sm font-medium text-black">
            Status
            <select
              className="mt-1 w-full rounded-xl border px-3 py-2 text-sm disabled:bg-slate-50"
              value={invoiceForm.status}
              disabled={Boolean(invoice?.dicetak_at)}
              onChange={(e) =>
                setInvoiceForm({
                  ...invoiceForm,
                  status: e.target.value as InvoicePenawaran["status"],
                })
              }
            >
              <option value="draft">Draft</option>
              <option value="terbit">Terbit</option>
            </select>
          </label>
          <Field
            label="Keterangan"
            value={invoiceForm.keterangan}
            disabled={Boolean(invoice?.dicetak_at)}
            onChange={(v) => setInvoiceForm({ ...invoiceForm, keterangan: v })}
          />
          <div className="flex items-end">
            <button
              type="submit"
              disabled={Boolean(invoice?.dicetak_at)}
              className="rounded-xl border border-slate-900 bg-slate-200 px-4 py-2 text-sm text-black disabled:opacity-50"
            >
              {invoice ? "Update invoice" : "Buat invoice"}
            </button>
          </div>
        </form>
        {invoice ? (
          <p className="mt-4 text-sm text-black">
            Status saat ini: <strong>{labelStatusDokumen(invoice.status)}</strong> ·{" "}
            {formatCurrency(Number(invoice.nilai))}
          </p>
        ) : null}
        <InvoicePrintPanel
          penawaranId={penawaranId}
          invoice={invoice}
          penawaranNama={penawaran.nama}
          kontraktorNama={kontraktorNama}
          alamatProyek={alamatProyek}
          onInvoiceChange={(row) => {
            setInvoice(row);
            if (row) {
              setInvoiceForm({
                nomor: row.nomor,
                tanggal: row.tanggal,
                nilai: String(row.nilai),
                status: row.status,
                keterangan: row.keterangan,
              });
            }
          }}
        />
      </section>

      <SuratJalanPanel
        penawaranId={penawaranId}
        initialList={initialSuratJalan}
        initialPekerjaan={initialPekerjaan}
      />
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  required,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  return (
    <label className="block text-sm font-medium text-black">
      {label}
      <input
        type={type}
        required={required}
        disabled={disabled}
        className="mt-1 w-full rounded-xl border px-3 py-2 text-sm disabled:bg-slate-50"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
