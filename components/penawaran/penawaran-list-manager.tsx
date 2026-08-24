"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { ProgressBar } from "@/components/ui/progress-bar";
import { MoneyInput } from "@/components/ui/money-input";
import type { PembayaranPenawaran, Penawaran } from "@/lib/database.types";
import {
  HARI_SEBELUM_ARSIP,
  statusArsipDariSelesai,
  tanggalBayarTerakhirDari,
} from "@/lib/arsip-proyek";
import { formatCurrency, formatDate, parseNumberId, todayLocalISO } from "@/lib/format";
import {
  hitungTotalPenawaran,
  persentaseGabunganKeuanganPekerjaan,
  rataRataProgressPekerjaan,
  ringkasanKeuanganPenawaran,
} from "@/lib/penawaran";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type ProgressSnapshot = {
  pctDp: number;
  pctCicilan: number;
  pctPelunasan: number;
  pctTotalBayar: number;
  pctPekerjaan: number;
  pctGabungan: number;
  itemCount: number;
  pelunasanLunas: boolean;
  diArsip: boolean;
  arsipPada: string | null;
};

type Props = {
  lokasiId: string;
  alamatProyek: string;
  kontraktorNama: string;
  kontraktorId: string;
  initialList?: Penawaran[];
  initialItemCount?: Record<string, number>;
  initialProgress?: Record<string, ProgressSnapshot>;
  initialError?: string | null;
};

const emptyForm = {
  nomor: "",
  nama: "",
  tanggal: todayLocalISO(),
  jumlah_harga: "",
  diskon: "0",
};

const emptyProgress: ProgressSnapshot = {
  pctDp: 0,
  pctCicilan: 0,
  pctPelunasan: 0,
  pctTotalBayar: 0,
  pctPekerjaan: 0,
  pctGabungan: 0,
  itemCount: 0,
  pelunasanLunas: false,
  diArsip: false,
  arsipPada: null,
};

async function withTimeout<T>(promise: PromiseLike<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timeout setelah ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function PenawaranListManager({
  lokasiId,
  alamatProyek,
  kontraktorNama,
  kontraktorId,
  initialList = [],
  initialItemCount = {},
  initialProgress = {},
  initialError = null,
}: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [list, setList] = useState<Penawaran[]>(initialList);
  const [itemCount, setItemCount] = useState<Record<string, number>>(initialItemCount);
  const [progressById, setProgressById] = useState<Record<string, ProgressSnapshot>>(initialProgress);
  const [form, setForm] = useState(emptyForm);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [loading, setLoading] = useState(initialList.length === 0 && !initialError);
  const [tab, setTab] = useState<"aktif" | "arsip">("aktif");

  const loadProgressForRows = useCallback(
    async (rows: Penawaran[]) => {
      if (rows.length === 0) {
        setItemCount({});
        setProgressById({});
        return;
      }

      const snapshots = await withTimeout(
        Promise.all(
          rows.map(async (row) => {
            const [payRes, pkRes] = await Promise.all([
              supabase
                .from("pembayaran_penawaran")
                .select("jenis, jumlah, tanggal_bayar")
                .eq("penawaran_id", row.id),
              supabase
                .from("pekerjaan")
                .select("persentase_total")
                .eq("penawaran_id", row.id),
            ]);

            const pembayaran = (payRes.data ?? []) as Pick<
              PembayaranPenawaran,
              "jenis" | "jumlah" | "tanggal_bayar"
            >[];
            const ringkasan = ringkasanKeuanganPenawaran(
              row,
              pembayaran as PembayaranPenawaran[],
            );
            const pekerjaan = pkRes.data ?? [];
            const pctPekerjaan = rataRataProgressPekerjaan(pekerjaan);
            const pctGabungan = persentaseGabunganKeuanganPekerjaan(
              ringkasan.pctTotalBayar,
              pctPekerjaan,
            );
            const arsip = statusArsipDariSelesai({
              pctGabungan,
              pelunasanLunas: ringkasan.pelunasanLunas,
              tanggalBayarTerakhir: tanggalBayarTerakhirDari(pembayaran),
            });

            return [
              row.id,
              {
                pctDp: ringkasan.pctDp,
                pctCicilan: ringkasan.pctCicilan,
                pctPelunasan: ringkasan.pctPelunasan,
                pctTotalBayar: ringkasan.pctTotalBayar,
                pctPekerjaan,
                pctGabungan,
                itemCount: pekerjaan.length,
                pelunasanLunas: ringkasan.pelunasanLunas,
                diArsip: arsip.diArsip,
                arsipPada: arsip.arsipPada,
              } satisfies ProgressSnapshot,
            ] as const;
          }),
        ),
        15000,
        "Load progress penawaran",
      );

      const map = Object.fromEntries(snapshots);
      setProgressById(map);
      setItemCount(
        Object.fromEntries(
          Object.entries(map).map(([id, snap]) => [id, snap.itemCount]),
        ),
      );
    },
    [supabase],
  );

  const load = useCallback(async () => {
    try {
      const { data, error: err } = await withTimeout(
        supabase
          .from("penawaran")
          .select("*")
          .eq("lokasi_id", lokasiId)
          .order("tanggal", { ascending: false })
          .order("created_at", { ascending: false }),
        10000,
        "Load penawaran",
      );

      if (err) {
        setError(err.message);
        setList([]);
        return;
      }

      const rows = data ?? [];
      setList(rows);
      setError(null);
      await loadProgressForRows(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat penawaran");
    } finally {
      setLoading(false);
    }
  }, [supabase, lokasiId, loadProgressForRows]);

  useEffect(() => {
    void load();
    const ch = supabase
      .channel(`penawaran-list-${lokasiId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "penawaran" }, () => {
        void load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "pekerjaan" }, () => {
        void load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "pembayaran_penawaran" }, () => {
        void load();
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [supabase, lokasiId, load]);

  async function uploadPdf(penawaranId: string, file: File): Promise<string> {
    const path = `${penawaranId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.pdf`;
    const { error: uploadErr } = await supabase.storage.from("dokumen-penawaran").upload(path, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: "application/pdf",
    });
    if (uploadErr) throw new Error(uploadErr.message);
    const { data } = supabase.storage.from("dokumen-penawaran").getPublicUrl(path);
    return data.publicUrl;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const nama = form.nama.trim();
    if (!nama) return;

    if (pdfFile) {
      if (pdfFile.type !== "application/pdf" && !pdfFile.name.toLowerCase().endsWith(".pdf")) {
        setError("File penawaran harus berupa PDF.");
        return;
      }
      if (pdfFile.size > 10 * 1024 * 1024) {
        setError("Ukuran PDF maksimal 10 MB.");
        return;
      }
    }

    setSaving(true);
    try {
      const { data, error: err } = await withTimeout(
        supabase
          .from("penawaran")
          .insert({
            lokasi_id: lokasiId,
            nomor: form.nomor.trim() || `PNW-${Date.now().toString().slice(-6)}`,
            nama,
            tanggal: form.tanggal,
            jumlah_harga: parseNumberId(form.jumlah_harga),
            diskon: parseNumberId(form.diskon),
          })
          .select("id")
          .single(),
        10000,
        "Simpan penawaran",
      );

      if (err) {
        setError(err.message);
        return;
      }

      if (pdfFile && data?.id) {
        const filePdf = await uploadPdf(data.id, pdfFile);
        const { error: updateErr } = await supabase
          .from("penawaran")
          .update({ file_pdf: filePdf })
          .eq("id", data.id);
        if (updateErr) {
          setError(updateErr.message);
          await load();
          return;
        }
      }

      setForm(emptyForm);
      setPdfFile(null);
      setError(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan penawaran");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border bg-white p-6 shadow-sm">
        <p className="text-sm text-black">
          <Link href={`/kontraktor/${kontraktorId}`} className="hover:underline">
            {kontraktorNama}
          </Link>
          <span className="mx-2 text-slate-400">/</span>
          <span>{alamatProyek}</span>
        </p>
        <h2 className="mt-2 text-xl font-semibold text-black">Penawaran</h2>
        <p className="mt-1 text-sm text-black">
          Satu penawaran berisi beberapa item pekerjaan. DP, cicilan, pelunasan,
          invoice, dan surat jalan dikelola di Modal (per proyek).
        </p>
      </div>

      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-black">
          {error}
          {error.toLowerCase().includes("penawaran") || error.toLowerCase().includes("schema") ? (
            <span className="mt-1 block text-xs">
              Jalankan SQL <code>scripts/apply-penawaran.sql</code> di Supabase jika tabel belum ada.
            </span>
          ) : null}
        </p>
      ) : null}

      <section className="rounded-2xl border bg-white p-6 shadow-sm">
        <h3 className="font-semibold text-black">Buat penawaran baru</h3>
        <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={submit}>
          <Field
            label="Nomor"
            value={form.nomor}
            onChange={(v) => setForm({ ...form, nomor: v })}
            placeholder="Opsional — auto jika kosong"
          />
          <Field
            label="Tanggal"
            value={form.tanggal}
            onChange={(v) => setForm({ ...form, tanggal: v })}
            type="date"
          />
          <Field
            label="Nama penawaran"
            value={form.nama}
            onChange={(v) => setForm({ ...form, nama: v })}
            required
          />
          <MoneyInput
            label="Jumlah harga"
            value={form.jumlah_harga}
            onChange={(v) => setForm({ ...form, jumlah_harga: v })}
          />
          <MoneyInput
            label="Diskon"
            value={form.diskon}
            onChange={(v) => setForm({ ...form, diskon: v })}
          />
          <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 sm:col-span-2">
            <p className="text-xs font-medium text-slate-600">Total</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums text-black">
              {formatCurrency(
                hitungTotalPenawaran(
                  parseNumberId(form.jumlah_harga),
                  parseNumberId(form.diskon),
                ),
              )}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Total = Jumlah harga − Diskon. Dipakai untuk DP, cicilan, pelunasan.
            </p>
          </div>
          <label className="block text-sm font-medium text-black">
            File PDF penawaran
            <input
              type="file"
              accept="application/pdf,.pdf"
              className="mt-1 block w-full text-sm file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-green-500 file:bg-green-200 file:px-3 file:py-1.5 file:font-medium file:text-black hover:file:bg-green-300"
              onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
            />
            <span className="mt-1 block text-xs font-normal text-slate-600">
              Opsional · PDF maksimal 10 MB
              {pdfFile ? ` · ${pdfFile.name}` : ""}
            </span>
          </label>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl border border-slate-900 bg-slate-200 px-4 py-2 text-sm text-black disabled:opacity-60"
            >
              {saving ? "Menyimpan…" : "Simpan penawaran"}
            </button>
          </div>
        </form>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab("aktif")}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                tab === "aktif"
                  ? "border-slate-900 bg-slate-200 text-black"
                  : "bg-white text-slate-700"
              }`}
            >
              Aktif
            </button>
            <button
              type="button"
              onClick={() => setTab("arsip")}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                tab === "arsip"
                  ? "border-slate-900 bg-slate-200 text-black"
                  : "bg-white text-slate-700"
              }`}
            >
              Arsip
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            100% + lunas → pindah ke Arsip setelah {HARI_SEBELUM_ARSIP} hari
          </p>
        </div>

        {loading ? <p className="text-sm text-black">Memuat…</p> : null}
        {!loading && list.length === 0 ? (
          <p className="rounded-2xl border border-dashed bg-white px-6 py-10 text-center text-sm text-black">
            Belum ada penawaran. Buat penawaran pertama untuk proyek ini.
          </p>
        ) : null}
        {!loading &&
        list.filter((item) => {
          const diArsip = (progressById[item.id] ?? emptyProgress).diArsip;
          return tab === "arsip" ? diArsip : !diArsip;
        }).length === 0 &&
        list.length > 0 ? (
          <p className="rounded-2xl border border-dashed bg-white px-6 py-8 text-center text-sm text-slate-600">
            {tab === "arsip"
              ? "Belum ada penawaran di arsip."
              : "Tidak ada penawaran aktif (semua sudah di arsip)."}
          </p>
        ) : null}
        {list
          .filter((item) => {
            const diArsip = (progressById[item.id] ?? emptyProgress).diArsip;
            return tab === "arsip" ? diArsip : !diArsip;
          })
          .map((item) => {
          const progress = progressById[item.id] ?? {
            ...emptyProgress,
            itemCount: itemCount[item.id] ?? 0,
          };
          return (
            <Link
              key={item.id}
              href={`/proyek/${lokasiId}/penawaran/${item.id}`}
              className="block rounded-2xl border bg-white p-5 shadow-sm transition hover:border-slate-400"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    {item.nomor || "Tanpa nomor"}
                    {progress.diArsip ? " · Arsip" : ""}
                  </p>
                  <h3 className="mt-1 text-lg font-semibold text-black">{item.nama}</h3>
                  <p className="mt-1 text-sm text-black">{formatDate(item.tanggal)}</p>
                  {item.file_pdf ? (
                    <p className="mt-1 text-xs text-slate-600">PDF penawaran tersedia</p>
                  ) : null}
                  {!progress.diArsip &&
                  progress.pctGabungan >= 100 &&
                  progress.pelunasanLunas &&
                  progress.arsipPada ? (
                    <p className="mt-1 text-xs text-amber-700">
                      Masuk arsip mulai {formatDate(progress.arsipPada)}
                    </p>
                  ) : null}
                </div>
                <div className="text-right text-sm text-black">
                  <p className="text-xs text-slate-500">Total</p>
                  <p className="font-semibold tabular-nums">
                    {formatCurrency(Number(item.nilai_total))}
                  </p>
                  {Number(item.diskon) > 0 ? (
                    <p className="mt-1 text-xs text-slate-500">
                      Diskon {formatCurrency(Number(item.diskon))}
                    </p>
                  ) : null}
                  <p className="mt-2 text-xs font-medium">
                    {progress.itemCount} item pekerjaan
                  </p>
                </div>
              </div>

              <div className="mt-4">
                <MiniProgress
                  label="Progress (kerja + bayar)"
                  value={progress.pctGabungan}
                />
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Kerja {progress.pctPekerjaan}% · Bayar {progress.pctTotalBayar}%
                </p>
              </div>
            </Link>
          );
        })}
      </section>
    </div>
  );
}

function MiniProgress({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
      <ProgressBar value={value} label={label} compact />
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  required,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  placeholder?: string;
}) {
  return (
    <label className="block text-sm font-medium text-black">
      {label}
      <input
        type={type}
        required={required}
        placeholder={placeholder}
        className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
