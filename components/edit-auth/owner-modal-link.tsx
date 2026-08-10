"use client";

import Link from "next/link";

type Props = {
  penawaranId: string;
};

/** Sementara tanpa sandi — tautan modal selalu tampil. */
export function OwnerModalLink({ penawaranId }: Props) {
  return (
    <Link
      href={`/modal/${penawaranId}`}
      className="rounded-xl border border-slate-900 bg-slate-200 px-3 py-2 text-sm font-medium text-black"
    >
      Isi modal →
    </Link>
  );
}
