"use client";

import Link from "next/link";

export type ModalProyekRow = {
  lokasiId: string;
  alamat: string;
  kontraktorNama: string;
  penawaranCount: number;
  itemCount: number;
};

type Props = {
  initialRows: ModalProyekRow[];
};

export function ModalProyekList({ initialRows }: Props) {
  if (initialRows.length === 0) {
    return (
      <p className="text-sm text-slate-600">
        Tidak ada proyek.{" "}
        <Link href="/kontraktor" className="underline">
          Buat / lihat kontraktor
        </Link>
        .
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {initialRows.map((row) => (
        <article
          key={row.lokasiId}
          className="flex flex-col gap-3 rounded-2xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              {row.kontraktorNama}
            </p>
            <h3 className="mt-1 truncate text-lg font-semibold text-black">
              {row.alamat}
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              {row.penawaranCount} penawaran · {row.itemCount} item pekerjaan
            </p>
          </div>
          <Link
            href={`/modal/proyek/${row.lokasiId}`}
            className="rounded-xl border border-slate-900 bg-slate-200 px-4 py-2 text-sm font-medium text-black"
          >
            Isi modal & keuangan
          </Link>
        </article>
      ))}
    </div>
  );
}
