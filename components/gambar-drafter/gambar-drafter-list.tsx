"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatDate } from "@/lib/format";
import { updateStageStatus } from "@/lib/pekerjaan-stages";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  OPSI_STATUS_TAHAP,
  type StatusTahap,
} from "@/lib/workflow";

export type GambarDrafterRow = {
  pekerjaanId: string;
  pekerjaanNama: string;
  createdAt: string;
  lokasiId: string;
  alamat: string;
  kontraktorId: string;
  kontraktorNama: string;
  gambarKerjaId: string | null;
  status: StatusTahap;
  fileReferensi: string | null;
};

type Props = {
  initialRows: GambarDrafterRow[];
  kontraktorOptions: { id: string; nama: string }[];
};

export function GambarDrafterList({ initialRows, kontraktorOptions }: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const { runProtected, isAuthenticated } = useEditAuth();
  const [rows, setRows] = useState(initialRows);
  const [statusFilter, setStatusFilter] = useState<"all" | StatusTahap>("all");
  const [kontraktorFilter, setKontraktorFilter] = useState("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (kontraktorFilter !== "all" && r.kontraktorId !== kontraktorFilter) {
        return false;
      }
      return true;
    });
  }, [rows, statusFilter, kontraktorFilter]);

  async function ensureGambarKerjaId(row: GambarDrafterRow): Promise<string | null> {
    if (row.gambarKerjaId) return row.gambarKerjaId;
    const { data, error: err } = await supabase
      .from("gambar_kerja")
      .insert({ pekerjaan_id: row.pekerjaanId, persentase: 0 })
      .select("id")
      .maybeSingle();
    if (err) {
      setError(err.message);
      return null;
    }
    const id = data?.id ?? null;
    if (id) {
      setRows((prev) =>
        prev.map((r) =>
          r.pekerjaanId === row.pekerjaanId ? { ...r, gambarKerjaId: id } : r,
        ),
      );
    }
    return id;
  }

  async function setStatus(row: GambarDrafterRow, status: StatusTahap) {
    if (row.status === status) return;
    setBusyId(row.pekerjaanId);
    setError(null);
    const gambarId = await ensureGambarKerjaId(row);
    if (!gambarId) {
      setBusyId(null);
      return;
    }
    const { error: err } = await updateStageStatus(
      supabase,
      "gambar_kerja",
      gambarId,
      status,
    );
    if (err) {
      setError(err.message);
      setBusyId(null);
      return;
    }
    setRows((prev) =>
      prev.map((r) =>
        r.pekerjaanId === row.pekerjaanId ? { ...r, status, gambarKerjaId: gambarId } : r,
      ),
    );
    setBusyId(null);
  }

  async function uploadFile(row: GambarDrafterRow, file: File | null) {
    if (!file) return;
    setBusyId(row.pekerjaanId);
    setError(null);
    const gambarId = await ensureGambarKerjaId(row);
    if (!gambarId) {
      setBusyId(null);
      return;
    }

    const ext = file.name.split(".").pop()?.toLowerCase() || "bin";
    const path = `gambar-drafter/${row.pekerjaanId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error: uploadErr } = await supabase.storage
      .from("dokumen-penawaran")
      .upload(path, file, { upsert: false });
    if (uploadErr) {
      setError(uploadErr.message);
      setBusyId(null);
      return;
    }
    const { data: urlData } = supabase.storage
      .from("dokumen-penawaran")
      .getPublicUrl(path);
    const publicUrl = urlData.publicUrl;

    const nextStatus: StatusTahap =
      row.status === "menunggu" ? "proses" : row.status;
    const { error: err } = await supabase
      .from("gambar_kerja")
      .update({
        file_referensi: publicUrl,
        status: nextStatus,
        persentase: nextStatus === "lengkap" ? 100 : nextStatus === "proses" ? 50 : 0,
      })
      .eq("id", gambarId);
    if (err) {
      setError(err.message);
      setBusyId(null);
      return;
    }

    setRows((prev) =>
      prev.map((r) =>
        r.pekerjaanId === row.pekerjaanId
          ? {
              ...r,
              gambarKerjaId: gambarId,
              fileReferensi: publicUrl,
              status: nextStatus,
            }
          : r,
      ),
    );
    setBusyId(null);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <label className="text-sm text-black">
          Status
          <select
            className="ml-2 rounded-lg border px-2 py-1.5 text-sm"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "all" | StatusTahap)
            }
          >
            <option value="all">Semua</option>
            {OPSI_STATUS_TAHAP.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-black">
          Kontraktor
          <select
            className="ml-2 rounded-lg border px-2 py-1.5 text-sm"
            value={kontraktorFilter}
            onChange={(e) => setKontraktorFilter(e.target.value)}
          >
            <option value="all">Semua</option>
            {kontraktorOptions.map((k) => (
              <option key={k.id} value={k.id}>
                {k.nama}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-black">
          {error}
        </p>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-2 font-medium">Tanggal masuk</th>
              <th className="px-3 py-2 font-medium">Kontraktor</th>
              <th className="px-3 py-2 font-medium">Proyek</th>
              <th className="px-3 py-2 font-medium">Item</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-slate-600">
                  Tidak ada item untuk filter ini.
                </td>
              </tr>
            ) : (
              filtered.map((row) => {
                const busy = busyId === row.pekerjaanId;
                return (
                  <tr
                    key={row.pekerjaanId}
                    className="border-b border-slate-100 align-top"
                  >
                    <td className="whitespace-nowrap px-3 py-3 text-black">
                      {formatDate(row.createdAt.slice(0, 10))}
                    </td>
                    <td className="px-3 py-3 text-black">{row.kontraktorNama}</td>
                    <td className="px-3 py-3 text-black">
                      <Link
                        href={`/proyek/${row.lokasiId}`}
                        className="hover:underline"
                      >
                        {row.alamat}
                      </Link>
                    </td>
                    <td className="px-3 py-3 text-black">
                      <Link
                        href={`/pekerjaan/${row.pekerjaanId}`}
                        className="hover:underline"
                      >
                        {row.pekerjaanNama}
                      </Link>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-col gap-2">
                        <StatusBadge status={row.status} variant="tahap" />
                        <div className="flex flex-wrap gap-1">
                          {OPSI_STATUS_TAHAP.map((o) => (
                            <button
                              key={o.value}
                              type="button"
                              disabled={busy || row.status === o.value}
                              title={
                                isAuthenticated
                                  ? undefined
                                  : "Hanya user utama (sandi pemilik)"
                              }
                              onClick={() =>
                                runProtected(() => void setStatus(row, o.value))
                              }
                              className={`rounded border px-2 py-0.5 text-[11px] disabled:opacity-50 ${
                                row.status === o.value
                                  ? "border-slate-900 bg-slate-200"
                                  : isAuthenticated
                                    ? "border-slate-200 bg-white hover:bg-slate-50"
                                    : "border-amber-200 bg-amber-50 text-black"
                              }`}
                            >
                              {o.label}
                            </button>
                          ))}
                        </div>
                        {!isAuthenticated ? (
                          <p className="text-[11px] text-slate-500">
                            Ubah status: sandi pemilik
                          </p>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-col gap-2">
                        <label className="inline-flex cursor-pointer items-center rounded-lg border border-slate-900 bg-slate-200 px-2.5 py-1.5 text-xs font-medium text-black hover:bg-slate-300">
                          {busy ? "…" : "Upload"}
                          <input
                            type="file"
                            accept="image/*,.pdf,application/pdf"
                            className="hidden"
                            disabled={busy}
                            onChange={(e) => {
                              const f = e.target.files?.[0] ?? null;
                              e.target.value = "";
                              void uploadFile(row, f);
                            }}
                          />
                        </label>
                        {row.fileReferensi ? (
                          <a
                            href={row.fileReferensi}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs text-slate-700 underline"
                          >
                            Lihat file
                          </a>
                        ) : (
                          <span className="text-xs text-slate-500">Belum ada file</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
