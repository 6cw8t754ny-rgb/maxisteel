"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { useProtectedAction } from "@/hooks/use-protected-action";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export type ProduksiListRow = {
  penawaranId: string;
  nomor: string;
  nama: string;
  lokasiId: string;
  alamat: string;
  kontraktorNama: string;
  itemCount: number;
  /** Gabungan (kerja + bayar) / 2 — angka besar di list. */
  progress: number;
  progressKerja: number;
  progressBayar: number;
};

type Props = {
  initialRows: ProduksiListRow[];
};

export function ProduksiList({ initialRows }: Props) {
  const router = useRouter();
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const runProtected = useProtectedAction();
  const [rows, setRows] = useState(initialRows);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function hideFromProduksi(penawaranId: string) {
    setBusyId(penawaranId);
    setError(null);
    const { error: err } = await supabase
      .from("penawaran")
      .update({ produksi_disembunyikan: true })
      .eq("id", penawaranId);

    setBusyId(null);

    if (err) {
      const msg = err.message.toLowerCase();
      if (
        msg.includes("produksi_disembunyikan") ||
        msg.includes("does not exist") ||
        msg.includes("schema cache")
      ) {
        setError(
          "Kolom produksi belum siap. Jalankan: node scripts/apply-produksi-disembunyikan.mjs",
        );
        return;
      }
      setError(err.message);
      return;
    }

    setRows((prev) => prev.filter((r) => r.penawaranId !== penawaranId));
    router.refresh();
  }

  if (rows.length === 0) {
    return (
      <p className="text-sm text-slate-600">
        Tidak ada pekerjaan aktif di Produksi.{" "}
        <Link href="/kontraktor" className="underline">
          Buat / lihat penawaran
        </Link>
        .
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-black">
          {error}
        </p>
      ) : null}

      {rows.map((row) => {
        const pct = Math.round(row.progress);
        const selesai = pct >= 100 && row.itemCount > 0;
        return (
          <article
            key={row.penawaranId}
            className="flex flex-col gap-3 rounded-2xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                {row.nomor}
              </p>
              <h3 className="mt-1 truncate text-lg font-semibold text-black">
                {row.nama || row.nomor}
              </h3>
              <p className="mt-1 text-sm text-slate-700">
                {row.kontraktorNama} · {row.alamat}
              </p>
              <p className="mt-1 text-sm text-slate-600">
                {row.itemCount} item pekerjaan
              </p>
            </div>
              <div className="flex shrink-0 flex-wrap items-center gap-3">
              <div className="text-right">
                <p
                  className={`text-4xl font-semibold tabular-nums leading-none sm:text-5xl ${
                    pct >= 100 ? "text-green-700" : "text-rose-700"
                  }`}
                  aria-label={`Progress kerja dan bayar ${pct} persen`}
                >
                  {pct}
                  <span className="text-2xl sm:text-3xl">%</span>
                </p>
                <p className="mt-1 text-xs text-slate-600">Progress (kerja + bayar)</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Kerja {Math.round(row.progressKerja)}% · Bayar{" "}
                  {Math.round(row.progressBayar)}%
                </p>
              </div>
              <Link
                href={`/produksi/${row.penawaranId}`}
                className="rounded-xl border border-slate-900 bg-slate-200 px-4 py-2 text-sm font-medium text-black"
              >
                Kelola pekerjaan
              </Link>
              {selesai ? (
                <button
                  type="button"
                  disabled={busyId === row.penawaranId}
                  className="rounded-xl border border-rose-200 px-4 py-2 text-sm font-medium text-rose-800 hover:bg-rose-50 disabled:opacity-60"
                  onClick={() =>
                    runProtected(() => hideFromProduksi(row.penawaranId))
                  }
                >
                  {busyId === row.penawaranId
                    ? "Menghapus…"
                    : "Hapus dari Produksi"}
                </button>
              ) : null}
            </div>
          </article>
        );
      })}
    </div>
  );
}
