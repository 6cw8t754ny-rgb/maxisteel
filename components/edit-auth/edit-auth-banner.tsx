"use client";

import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import { labelRole } from "@/lib/app-auth";

export function EditAuthBanner() {
  const { user, isLoading, logout } = useEditAuth();

  if (isLoading) {
    return <div className="h-8 min-w-[8rem]" aria-hidden />;
  }

  if (!user) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-black">
        {user.display_name} · {labelRole(user.role)}
      </span>
      <button
        type="button"
        onClick={() => void logout()}
        className="rounded-full border border-slate-300 px-3 py-1.5 text-xs font-medium text-black hover:bg-slate-50"
      >
        Keluar
      </button>
    </div>
  );
}
