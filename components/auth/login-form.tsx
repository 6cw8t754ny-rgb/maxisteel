"use client";

import { useState } from "react";

import { loginAction } from "@/app/actions/app-auth";
import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import { homePathForRole } from "@/lib/app-auth";

export function LoginForm() {
  const { refresh } = useEditAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const result = await loginAction(username, password);
    if (!result.ok) {
      setBusy(false);
      setError(result.error);
      return;
    }
    // Muat ulang session di client, lalu full navigate agar Menu Utama terisi
    await refresh();
    window.location.assign(homePathForRole(result.user.role));
  }

  return (
    <form className="mt-8 space-y-4" onSubmit={(e) => void onSubmit(e)}>
      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-black">
          {error}
        </p>
      ) : null}
      <label className="block text-sm font-medium text-black">
        Username
        <input
          autoComplete="username"
          autoFocus
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
          value={username}
          disabled={busy}
          onChange={(e) => setUsername(e.target.value)}
        />
      </label>
      <label className="block text-sm font-medium text-black">
        Sandi
        <input
          type="password"
          autoComplete="current-password"
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
          value={password}
          disabled={busy}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <button
        type="submit"
        disabled={busy}
        className="w-full rounded-xl border border-slate-900 bg-slate-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
      >
        {busy ? "Memeriksa…" : "Masuk"}
      </button>
    </form>
  );
}
