"use client";

import Link from "next/link";

import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";

type Props = {
  penawaranId: string;
};

/** Tautan isi modal — hanya terlihat setelah sandi pemilik. */
export function OwnerModalLink({ penawaranId }: Props) {
  const { isAuthenticated, isConfigured, isLoading } = useEditAuth();

  if (isLoading || (isConfigured && !isAuthenticated)) return null;

  return (
    <Link
      href={`/modal/${penawaranId}`}
      className="rounded-xl border border-slate-900 bg-slate-200 px-3 py-2 text-sm font-medium text-black"
    >
      Isi modal (pemilik) →
    </Link>
  );
}
