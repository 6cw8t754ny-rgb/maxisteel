"use client";

import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";

export function EditAuthBanner() {
  const { isAuthenticated, isConfigured, isLoading, openPasswordPrompt, logout } = useEditAuth();

  // Placeholder tetap agar SSR === first client paint (hindari hydration mismatch).
  if (isLoading || !isConfigured) {
    return <div className="h-8 min-w-[8rem]" aria-hidden />;
  }

  if (isAuthenticated) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full border border-green-400 bg-green-100 px-3 py-1.5 text-xs font-medium text-black">
          Mode edit aktif
        </span>
        <button
          type="button"
          onClick={() => void logout()}
          className="rounded-full border border-slate-200 px-3 py-1.5 text-xs font-medium text-black hover:bg-slate-50"
        >
          Keluar
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="rounded-full border border-red-400 bg-red-100 px-3 py-1.5 text-xs font-medium text-black">
        Mode baca saja
      </span>
      <button
        type="button"
        onClick={openPasswordPrompt}
        className="rounded-full border border-slate-900 bg-slate-200 px-3 py-1.5 text-xs font-medium text-black hover:bg-slate-300"
      >
        Masukkan Sandi
      </button>
    </div>
  );
}
