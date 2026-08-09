"use client";

import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";

type Props = {
  children: React.ReactNode;
  /** Judul singkat saat terkunci */
  lockedTitle?: string;
  lockedHint?: string;
};

/**
 * Konten sensitif (modal, margin, kas pribadi) — hanya setelah sandi edit.
 * Pegawai di mode baca saja tidak melihat angka keuntungan.
 */
export function OwnerSecret({
  children,
  lockedTitle = "Hanya pemilik",
  lockedHint = "Masukkan sandi edit untuk melihat modal, margin, dan ringkasan kas.",
}: Props) {
  const { isAuthenticated, isConfigured, isLoading, openPasswordPrompt } =
    useEditAuth();

  if (isLoading) {
    return (
      <div
        className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-slate-100"
        aria-hidden
      />
    );
  }

  if (!isConfigured || isAuthenticated) {
    return <>{children}</>;
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 px-5 py-6 text-black shadow-sm">
      <p className="text-sm font-semibold">{lockedTitle}</p>
      <p className="mt-1 text-sm text-slate-600">{lockedHint}</p>
      <button
        type="button"
        onClick={openPasswordPrompt}
        className="mt-4 rounded-xl border border-slate-900 bg-slate-200 px-4 py-2 text-sm font-medium text-black"
      >
        Masukkan Sandi
      </button>
    </div>
  );
}
