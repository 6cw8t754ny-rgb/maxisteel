"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import { canActivateStokWajibGudang } from "@/lib/app-auth";
import { formatDate } from "@/lib/format";
import {
  aktifkanStokWajibGudang,
  loadStokWajibGudang,
  type StatusStokWajibGudang,
} from "@/lib/stok-mode";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = {
  onActivated?: (status: StatusStokWajibGudang) => void;
};

export function StokWajibGudangButton({ onActivated }: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const { user } = useEditAuth();
  const canActivate = user ? canActivateStokWajibGudang(user.role) : false;

  const [status, setStatus] = useState<StatusStokWajibGudang | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const s = await loadStokWajibGudang(supabase);
      setStatus(s);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat status");
    }
  }, [supabase]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (!canActivate) return null;
  if (!status) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
        Memuat status mode stok…
      </div>
    );
  }

  async function handleAktifkan() {
    if (!user || !status || status.aktif || busy) return;
    const ok = window.confirm(
      [
        "Aktifkan MODE WAJIB GUDANG?",
        "",
        "Setelah ini:",
        "• Aktual bahan WAJIB ambil dari stock inventory",
        "• Harga aktual terkunci (FIFO dari PO)",
        "• Tidak bisa isi harga manual lagi",
        "• Tombol ini hanya sekali pakai dan tidak bisa dibatalkan",
        "",
        "Pastikan katalog stok + sisa gudang + data proyek sudah lengkap.",
      ].join("\n"),
    );
    if (!ok) return;

    const ok2 = window.confirm(
      "Konfirmasi kedua: aktifkan sekarang? Tindakan ini permanen di sistem.",
    );
    if (!ok2) return;

    setBusy(true);
    setError(null);
    try {
      const result = await aktifkanStokWajibGudang(supabase, user.id);
      if (!result.ok) {
        setError(result.error);
        await refresh();
        return;
      }
      setStatus(result.status);
      onActivated?.(result.status);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengaktifkan");
    } finally {
      setBusy(false);
    }
  }

  if (status.aktif) {
    const tgl = status.aktifPada
      ? formatDate(status.aktifPada.slice(0, 10))
      : "—";
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
        <p className="text-sm font-semibold text-black">
          Mode wajib gudang aktif
        </p>
        <p className="mt-1 text-xs text-slate-700">
          Diaktifkan {tgl}. Aktual bahan hanya lewat stock inventory (PO →
          gudang). Tombol sekali-pakai sudah digunakan.
        </p>
        {error ? (
          <p className="mt-2 text-xs text-rose-700">{error}</p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
      <p className="text-sm font-semibold text-black">
        Selesai masa transisi?
      </p>
      <p className="mt-1 text-xs text-slate-700">
        Jika stok gudang dan pemakaian bahan aktual di semua proyek sudah
        lengkap, aktifkan mode wajib gudang. Setelah itu Aktual hanya lewat
        PO → stock inventory (harga FIFO terkunci).{" "}
        <span className="font-medium text-black">Sekali pakai — tidak bisa dibatalkan.</span>
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleAktifkan()}
        className="mt-3 rounded-lg border border-slate-900 bg-slate-900 px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
      >
        {busy
          ? "Mengaktifkan…"
          : "Aktifkan wajib gudang (sekali pakai)"}
      </button>
      {error ? (
        <p className="mt-2 text-xs text-rose-700">{error}</p>
      ) : null}
    </div>
  );
}
