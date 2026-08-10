"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { loginAction } from "@/app/actions/app-auth";
import { homePathForRole, roleAllowsPath } from "@/lib/app-auth";

type Props = {
  nextPath: string;
};

export function LoginForm({ nextPath }: Props) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const result = await loginAction(username, password);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const candidate =
      nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
        ? nextPath
        : "";
    const dest =
      candidate && roleAllowsPath(result.user.role, candidate.split("?")[0] || "/")
        ? candidate
        : homePathForRole(result.user.role);
    router.replace(dest);
    router.refresh();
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
