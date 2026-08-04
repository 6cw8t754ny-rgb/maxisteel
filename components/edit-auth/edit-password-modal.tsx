"use client";

import { useEffect, useRef, useState } from "react";

type Props = {
  open: boolean;
  title?: string;
  description?: string;
  onClose: () => void;
  onSubmit: (password: string) => Promise<{ ok: true } | { ok: false; error: string }>;
};

export function EditPasswordModal({
  open,
  title = "Masukkan Sandi",
  description = "Edit dan hapus data memerlukan sandi admin.",
  onClose,
  onSubmit,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPassword("");
    setError(null);
    const t = window.setTimeout(() => inputRef.current?.focus(), 50);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!password.trim()) {
      setError("Sandi wajib diisi.");
      return;
    }

    setLoading(true);
    setError(null);
    const result = await onSubmit(password);
    setLoading(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Tutup"
        className="absolute inset-0 bg-black/40"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-password-title"
        className="relative w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <h2 id="edit-password-title" className="text-lg font-semibold text-black">
          {title}
        </h2>
        <p className="mt-2 text-sm text-black">{description}</p>

        <form className="mt-4 space-y-3" onSubmit={handleSubmit}>
          {error ? (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-black">
              {error}
            </p>
          ) : null}
          <label className="block text-sm font-medium text-black">
            Sandi
            <input
              ref={inputRef}
              type="password"
              autoComplete="current-password"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-black"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={loading}
            />
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border px-4 py-2 text-sm text-black"
              disabled={loading}
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-xl border border-slate-900 bg-slate-200 px-4 py-2 text-sm font-medium text-black"
              disabled={loading}
            >
              {loading ? "Memverifikasi..." : "Lanjutkan"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
