"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { PekerjaanListManager } from "@/components/pekerjaan/pekerjaan-list-manager";
import { PenawaranDokumenRingkas } from "@/components/penawaran/penawaran-dokumen-ringkas";
import { MoneyInput } from "@/components/ui/money-input";
import { ProgressBar } from "@/components/ui/progress-bar";
import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import { useProtectedAction } from "@/hooks/use-protected-action";
import type {
  InvoicePenawaran,
  PembayaranPenawaran,
  Penawaran,
} from "@/lib/database.types";
import { formatCurrency, formatDate, parseNumberId } from "@/lib/format";
import {
  hitungTotalPenawaran,
  labelJenisPembayaran,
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
  initialInvoices?: InvoicePenawaran[];
  initialSuratJalan?: unknown[];
  initialPekerjaan?: import("@/lib/database.types").Pekerjaan[];
  initialStagesByPekerjaan?: Record<
    string,
    import("@/lib/pekerjaan-stages").PekerjaanStages
  >;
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
  initialInvoices,
  initialPekerjaan = [],
  initialStagesByPekerjaan = {},
}: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const runProtected = useProtectedAction();
  const { canDelete, auditUpdate } = useEditAuth();
  const [penawaran, setPenawaran] = useState<Penawaran>(initialPenawaran);
  const [jumlahHargaDraft, setJumlahHargaDraft] = useState(
    String(
      initialPenawaran.jumlah_harga ?? initialPenawaran.nilai_total ?? 0,
    ),
  );
  const [diskonDraft, setDiskonDraft] = useState(
    String(initialPenawaran.diskon ?? 0),
  );
  const [tanggalDraft, setTanggalDraft] = useState(
    initialPenawaran.tanggal || "",
  );
  const [tanggalSaving, setTanggalSaving] = useState(false);
  const [nilaiSaving, setNilaiSaving] = useState(false);
  const [pembayaran, setPembayaran] =
    useState<PembayaranPenawaran[]>(initialPembayaran);
  const [progressPekerjaan, setProgressPekerjaan] = useState(() => {
    if (initialPekerjaan.length === 0) return 0;
    const sum = initialPekerjaan.reduce(
      (acc, row) => acc + Number(row.persentase_total || 0),
      0,
    );
    return Math.round(sum / initialPekerjaan.length);
  });
  const [jumlahPekerjaan, setJumlahPekerjaan] = useState(
    initialPekerjaan.length,
  );
  const [error, setError] = useState<string | null>(null);
  const [pdfUploading, setPdfUploading] = useState(false);

  const load = useCallback(async () => {
    try {
      const [pn, pb] = await Promise.all([
        supabase.from("penawaran").select("*").eq("id", penawaranId).maybeSingle(),
        supabase
          .from("pembayaran_penawaran")
          .select("*")
          .eq("penawaran_id", penawaranId)
          .order("tanggal_bayar", { ascending: false }),
      ]);

      if (pn.error) {
        setError(pn.error.message);
        return;
      }
      if (!pn.data) {
        setError("Penawaran tidak ditemukan.");
        return;
      }

      setPenawaran(pn.data);
      setJumlahHargaDraft(
        String(pn.data.jumlah_harga ?? pn.data.nilai_total ?? 0),
      );
      setDiskonDraft(String(pn.data.diskon ?? 0));
      setTanggalDraft(pn.data.tanggal || "");
      setPembayaran(pb.data ?? []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat penawaran");
    }
  }, [supabase, penawaranId]);

  useEffect(() => {
    void load();
    const ch = supabase
      .channel(`penawaran-detail-${penawaranId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "penawaran" },
        () => void load(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "pembayaran_penawaran" },
        () => void load(),
      )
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
    () =>
      persentaseGabunganKeuanganPekerjaan(
        ringkasan.pctTotalBayar,
        progressPekerjaan,
      ),
    [ringkasan.pctTotalBayar, progressPekerjaan],
  );

  const onPekerjaanProgressChange = useCallback(
    (info: { percent: number; count: number }) => {
      setProgressPekerjaan(info.percent);
      setJumlahPekerjaan(info.count);
    },
    [],
  );

  const totalDraft = useMemo(
    () => hitungTotalPenawaran(parseNumberId(jumlahHargaDraft), parseNumberId(diskonDraft)),
    [jumlahHargaDraft, diskonDraft],
  );

  async function saveTanggalPenawaran() {
    if (!canDelete) {
      setError("Hanya Pimpinan/Supervisor yang boleh mengubah tanggal penawaran.");
      return;
    }
    if (!tanggalDraft) {
      setError("Isi tanggal penawaran.");
      return;
    }
    setTanggalSaving(true);
    setError(null);
    const { error: err } = await supabase
      .from("penawaran")
      .update({ tanggal: tanggalDraft, ...auditUpdate() })
      .eq("id", penawaranId);
    setTanggalSaving(false);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  }

  async function saveNilaiTotal() {
    setNilaiSaving(true);
    setError(null);
    const jumlahHarga = parseNumberId(jumlahHargaDraft);
    const diskon = parseNumberId(diskonDraft);
    if (diskon > jumlahHarga) {
      setNilaiSaving(false);
      setError("Diskon tidak boleh melebihi Jumlah harga.");
      return;
    }
    const { error: err } = await supabase
      .from("penawaran")
      .update({ jumlah_harga: jumlahHarga, diskon })
      .eq("id", penawaranId);
    setNilaiSaving(false);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  }

  async function uploadPdfPenawaran(file: File) {
    setPdfUploading(true);
    try {
      if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
        setError("File harus PDF.");
        return;
      }
      if (file.size > 20 * 1024 * 1024) {
        setError("Ukuran PDF maksimal 20 MB.");
        return;
      }
      const path = `${penawaranId}/penawaran-${Date.now()}.pdf`;
      const { error: uploadErr } = await supabase.storage
        .from("dokumen-penawaran")
        .upload(path, file, {
          cacheControl: "3600",
          upsert: true,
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

  return (
    <div className="space-y-8">
      <div className="rounded-2xl border bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-black">
              <Link
                href={`/kontraktor/${kontraktorId}`}
                className="hover:underline"
              >
                {kontraktorNama}
              </Link>
              <span className="mx-2 text-slate-400">/</span>
              <Link href={`/proyek/${lokasiId}`} className="hover:underline">
                {alamatProyek}
              </Link>
              <span className="mx-2 text-slate-400">/</span>
              <span>{penawaran.nomor || "Penawaran"}</span>
            </p>
            <h2 className="mt-2 text-2xl font-semibold text-black">
              {penawaran.nama}
            </h2>
            {canDelete ? (
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <label className="block text-sm font-medium text-black">
                  Tanggal penawaran
                  <input
                    type="date"
                    className="mt-1 block rounded-xl border px-3 py-2 text-sm"
                    value={tanggalDraft}
                    onChange={(e) => setTanggalDraft(e.target.value)}
                  />
                </label>
                <button
                  type="button"
                  disabled={
                    tanggalSaving || tanggalDraft === penawaran.tanggal
                  }
                  onClick={() =>
                    runProtected(() => void saveTanggalPenawaran())
                  }
                  className="rounded-xl border border-slate-900 bg-slate-200 px-3 py-2 text-sm text-black disabled:opacity-50"
                >
                  {tanggalSaving ? "Menyimpan…" : "Simpan tanggal"}
                </button>
              </div>
            ) : (
              <p className="mt-1 text-sm text-black">
                {formatDate(penawaran.tanggal)}
              </p>
            )}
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
                <span className="text-sm text-slate-600">
                  Belum ada PDF penawaran
                </span>
              )}
              <label className="cursor-pointer rounded-xl border border-green-500 bg-green-200 px-3 py-2 text-sm font-medium text-black hover:bg-green-300">
                {pdfUploading
                  ? "Mengunggah…"
                  : penawaran.file_pdf
                    ? "Ganti PDF"
                    : "Upload PDF"}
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
              <Link
                href={`/modal/proyek/${lokasiId}`}
                className="rounded-xl border border-slate-900 bg-slate-200 px-3 py-2 text-sm font-medium text-black"
              >
                Pembayaran / Invoice / SJ di Modal →
              </Link>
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
            <p className="mt-1 text-xs text-slate-600">
              Progress (kerja + bayar)
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Kerja {progressPekerjaan}% · Bayar {ringkasan.pctTotalBayar}%
            </p>
          </div>
        </div>
      </div>

      <PenawaranDokumenRingkas penawaranId={penawaranId} />

      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-black">
          {error}
        </p>
      ) : null}

      <section className="rounded-2xl border bg-white p-6 shadow-sm">
        <h3 className="font-semibold text-black">Nilai penawaran</h3>
        <p className="mt-1 text-xs text-slate-600">
          Jumlah harga − Diskon = Total. Total dipakai untuk DP (50%), cicilan,
          dan pelunasan. Kelola pembayaran di{" "}
          <Link href={`/modal/proyek/${lokasiId}`} className="underline">
            Modal
          </Link>
          .
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <form
            className="space-y-3 rounded-xl border border-slate-100 bg-slate-50 px-4 py-3"
            onSubmit={(e) => {
              e.preventDefault();
              runProtected(() => void saveNilaiTotal());
            }}
          >
            <MoneyInput
              label="Jumlah harga"
              value={jumlahHargaDraft}
              onChange={setJumlahHargaDraft}
            />
            <MoneyInput
              label="Diskon"
              value={diskonDraft}
              onChange={setDiskonDraft}
            />
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
              <p className="text-xs font-medium text-slate-600">Total</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-black">
                {formatCurrency(totalDraft)}
              </p>
            </div>
            <button
              type="submit"
              disabled={nilaiSaving}
              className="rounded-xl border border-slate-900 bg-slate-200 px-4 py-2 text-sm text-black disabled:opacity-60"
            >
              {nilaiSaving ? "Menyimpan…" : "Simpan nilai"}
            </button>
          </form>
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
            </p>
            <div className="mt-2 border-t border-slate-200 pt-2">
              <ProgressBar
                value={progressPekerjaan}
                label={`Progress · ${jumlahPekerjaan} item`}
                compact
              />
            </div>
          </div>
        </div>

        <div className="mt-6 overflow-x-auto">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-black">
              Riwayat pembayaran
            </h4>
            <Link
              href={`/modal/proyek/${lokasiId}`}
              className="text-xs font-medium underline"
            >
              Tambah / kelola di Modal
            </Link>
          </div>
          {pembayaran.length === 0 ? (
            <p className="text-sm text-slate-600">
              Belum ada pembayaran. Input di Modal proyek.
            </p>
          ) : (
            <table className="w-full min-w-[480px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2 font-medium">Tanggal</th>
                  <th className="px-3 py-2 font-medium">Keterangan</th>
                  <th className="px-3 py-2 font-medium text-right">Jumlah</th>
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
                    <tr key={row.id} className="border-b border-slate-100">
                      <td className="whitespace-nowrap px-3 py-3 text-black">
                        {formatDate(row.tanggal_bayar)}
                      </td>
                      <td className="px-3 py-3 text-black">
                        <p className="font-medium">
                          {labelJenisPembayaran(row.jenis)}
                        </p>
                        {row.keterangan ? (
                          <p className="text-xs text-slate-600">
                            {row.keterangan}
                          </p>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-black">
                        {formatCurrency(Number(row.jumlah))}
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
          Tambah list item di sini. Detail bahan &amp; tahap diisi di Produksi /
          Modal.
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
            invoices:
              initialInvoices ??
              (initialInvoice ? [initialInvoice] : []),
          }}
          onProgressChange={onPekerjaanProgressChange}
          onHargaJualChange={() => void load()}
        />
      </section>
    </div>
  );
}
