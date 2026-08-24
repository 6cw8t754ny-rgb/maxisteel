"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { Kontraktor, PembayaranPenawaran, Penawaran } from "@/lib/database.types";
import { AuthorHint } from "@/components/auth/author-hint";
import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import { useProtectedAction } from "@/hooks/use-protected-action";
import {
  HARI_SEBELUM_ARSIP,
  semuaAnakDiArsip,
  statusArsipDariSelesai,
  tanggalBayarTerakhirDari,
} from "@/lib/arsip-proyek";
import {
  persentaseGabunganKeuanganPekerjaan,
  rataRataProgressPekerjaan,
  ringkasanKeuanganPenawaran,
} from "@/lib/penawaran";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export type KontraktorRow = Kontraktor & {
  lokasi_count: number;
  author_name?: string | null;
  diArsip?: boolean;
};

type Props = {
  initialRows?: KontraktorRow[];
  initialError?: string | null;
};

const empty = { nama: "" };

async function withTimeout<T>(promise: PromiseLike<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timeout setelah ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function KontraktorManager({
  initialRows = [],
  initialError = null,
}: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const runProtected = useProtectedAction();
  const { canEdit, canDelete, canSeeAuthor, auditInsert, auditUpdate } =
    useEditAuth();
  const [rows, setRows] = useState<KontraktorRow[]>(initialRows);
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(initialRows.length === 0 && !initialError);
  const [error, setError] = useState<string | null>(initialError);
  const [success, setSuccess] = useState<string | null>(null);
  const [tab, setTab] = useState<"aktif" | "arsip">("aktif");

  const load = useCallback(async () => {
    try {
      const { data, error: err } = await withTimeout(
        supabase.from("kontraktor").select("*").order("created_at", { ascending: false }),
        10000,
        "Load kontraktor",
      );

      if (err) {
        setError(err.message);
        return;
      }

      const kontraktorList = data ?? [];
      const userIds = [
        ...new Set(
          kontraktorList
            .map((r) => r.created_by)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      const nameById = new Map<string, string>();
      if (userIds.length > 0) {
        const { data: users } = await supabase
          .from("app_user")
          .select("id, display_name")
          .in("id", userIds);
        for (const u of users ?? []) {
          nameById.set(u.id, u.display_name);
        }
      }
      const withCounts = await withTimeout(
        Promise.all(
          kontraktorList.map(async (row) => {
            const { data: lokasiRows } = await supabase
              .from("lokasi")
              .select("id")
              .eq("kontraktor_id", row.id);
            const lokasiList = lokasiRows ?? [];

            const lokasiArsipFlags = await Promise.all(
              lokasiList.map(async (lok) => {
                const { data: penawaranRows } = await supabase
                  .from("penawaran")
                  .select("*")
                  .eq("lokasi_id", lok.id);
                const list = (penawaranRows ?? []) as Penawaran[];
                if (list.length === 0) return { diArsip: false };

                const flags = await Promise.all(
                  list.map(async (pn) => {
                    const [payRes, pkRes] = await Promise.all([
                      supabase
                        .from("pembayaran_penawaran")
                        .select("jenis, jumlah, tanggal_bayar")
                        .eq("penawaran_id", pn.id),
                      supabase
                        .from("pekerjaan")
                        .select("persentase_total")
                        .eq("penawaran_id", pn.id),
                    ]);
                    const pembayaran = (payRes.data ?? []) as Pick<
                      PembayaranPenawaran,
                      "jenis" | "jumlah" | "tanggal_bayar"
                    >[];
                    const ringkasan = ringkasanKeuanganPenawaran(
                      pn,
                      pembayaran as PembayaranPenawaran[],
                    );
                    const pctPekerjaan = rataRataProgressPekerjaan(
                      pkRes.data ?? [],
                    );
                    const pctGabungan = persentaseGabunganKeuanganPekerjaan(
                      ringkasan.pctTotalBayar,
                      pctPekerjaan,
                    );
                    return statusArsipDariSelesai({
                      pctGabungan,
                      pelunasanLunas: ringkasan.pelunasanLunas,
                      tanggalBayarTerakhir:
                        tanggalBayarTerakhirDari(pembayaran),
                    });
                  }),
                );
                return {
                  diArsip: semuaAnakDiArsip(
                    flags.map((f) => ({ diArsip: f.diArsip })),
                  ),
                };
              }),
            );

            return {
              ...row,
              lokasi_count: lokasiList.length,
              author_name: row.created_by
                ? nameById.get(row.created_by) ?? null
                : null,
              diArsip: semuaAnakDiArsip(lokasiArsipFlags),
            };
          }),
        ),
        30000,
        "Load jumlah lokasi",
      );

      setError(null);
      setRows(withCounts);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat kontraktor");
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    // Refresh di background; data awal sudah dari server.
    void load();

    const channel = supabase
      .channel("kontraktor-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "kontraktor" }, () => {
        void load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "lokasi" }, () => {
        void load();
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const nama = form.nama.trim();
    if (!nama) return;

    const save = async () => {
      try {
        if (editingId) {
          const current = rows.find((r) => r.id === editingId);
          if (current && !canEdit(current)) {
            setError("Tidak bisa diubah (bukan milik Anda hari ini / tidak berwenang).");
            return;
          }
        }
        const result = editingId
          ? await withTimeout(
              supabase
                .from("kontraktor")
                .update({ nama, ...auditUpdate() })
                .eq("id", editingId),
              10000,
              "Update kontraktor",
            )
          : await withTimeout(
              supabase.from("kontraktor").insert({ nama, ...auditInsert() }),
              10000,
              "Tambah kontraktor",
            );

        if (result.error) {
          setSuccess(null);
          setError(result.error.message);
          return;
        }

        setError(null);
        setSuccess(
          editingId ? "Nama kontraktor diperbarui." : "Kontraktor baru ditambahkan.",
        );
        setForm(empty);
        setEditingId(null);
        await load();
      } catch (err) {
        setSuccess(null);
        setError(err instanceof Error ? err.message : "Gagal menyimpan kontraktor");
      }
    };

    if (editingId) {
      runProtected(save);
      return;
    }

    await save();
  }

  function remove(row: KontraktorRow) {
    runProtected(async () => {
      if (!canDelete) {
        setError("Hanya Pimpinan/Supervisor yang boleh menghapus.");
        return;
      }
      if (!confirm(`Hapus kontraktor "${row.nama}" beserta semua lokasi proyeknya?`)) return;
      try {
        const { error: err } = await withTimeout(
          supabase.from("kontraktor").delete().eq("id", row.id),
          10000,
          "Hapus kontraktor",
        );
        if (err) setError(err.message);
        else {
          setError(null);
          await load();
        }
        if (editingId === row.id) {
          setEditingId(null);
          setForm(empty);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal menghapus kontraktor");
      }
    });
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[320px_1fr]">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold">
          {editingId ? "Edit Nama Kontraktor" : "Tambah Kontraktor"}
        </h2>
        <p className="mt-1 text-sm text-black">
          Cukup isi nama kontraktor. Alamat proyek ditambahkan setelah ini.
        </p>
        <form className="mt-4 space-y-3" onSubmit={submit}>
          {error ? (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-black">
              {error}
            </p>
          ) : null}
          {success ? (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-black">
              {success}
            </p>
          ) : null}
          <label className="block text-sm font-medium text-black">
            Nama Kontraktor
            <input
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              value={form.nama}
              placeholder="PT Baja Utama"
              onChange={(e) => setForm({ nama: e.target.value })}
            />
          </label>
          <div className="flex gap-2 pt-2">
            <button
              type="submit"
              className="rounded-xl bg-slate-200 px-4 py-2 text-sm font-medium text-black border border-slate-900"
            >
              {editingId ? "Simpan" : "Tambah"}
            </button>
            {editingId ? (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setForm(empty);
                }}
                className="rounded-xl border px-4 py-2 text-sm"
              >
                Batal
              </button>
            ) : null}
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b px-6 py-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Daftar Kontraktor</h2>
              <p className="text-sm text-black">
                Klik nama untuk kelola beberapa alamat proyek di bawah kontraktor tersebut.
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Semua lokasi selesai 100%+lunas → arsip setelah {HARI_SEBELUM_ARSIP}{" "}
                hari
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setTab("aktif")}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  tab === "aktif"
                    ? "border-slate-900 bg-slate-200 text-black"
                    : "bg-white text-slate-700"
                }`}
              >
                Aktif
              </button>
              <button
                type="button"
                onClick={() => setTab("arsip")}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  tab === "arsip"
                    ? "border-slate-900 bg-slate-200 text-black"
                    : "bg-white text-slate-700"
                }`}
              >
                Arsip
              </button>
            </div>
          </div>
        </div>
        <div className="p-6">
          {loading ? (
            <p className="text-sm text-black">Memuat...</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-black">Belum ada kontraktor.</p>
          ) : (
            <ul className="space-y-3">
              {rows
                .filter((row) =>
                  tab === "arsip" ? Boolean(row.diArsip) : !row.diArsip,
                )
                .map((row) => (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
                >
                  <div>
                    <Link
                      href={`/kontraktor/${row.id}`}
                      className="text-lg font-semibold text-black hover:underline"
                    >
                      {row.nama}
                      {row.diArsip ? (
                        <span className="ml-2 text-xs font-normal text-slate-500">
                          Arsip
                        </span>
                      ) : null}
                    </Link>
                    <p className="mt-1 text-sm text-black">
                      {row.lokasi_count} alamat proyek
                    </p>
                    {canSeeAuthor ? (
                      <AuthorHint name={row.author_name} at={row.created_at} />
                    ) : null}
                  </div>
                  <div className="flex gap-2">
                    <Link
                      href={`/kontraktor/${row.id}`}
                      className="rounded-lg border px-3 py-1.5 text-xs font-medium"
                    >
                      + Alamat Proyek
                    </Link>
                    {canEdit(row) ? (
                      <button
                        type="button"
                        onClick={() =>
                          runProtected(() => {
                            setEditingId(row.id);
                            setForm({ nama: row.nama });
                          })
                        }
                        className="rounded-lg border px-3 py-1.5 text-xs"
                      >
                        Edit
                      </button>
                    ) : null}
                    {canDelete ? (
                      <button
                        type="button"
                        onClick={() => remove(row)}
                        className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs text-black"
                      >
                        Hapus
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
              {rows.filter((row) =>
                tab === "arsip" ? Boolean(row.diArsip) : !row.diArsip,
              ).length === 0 ? (
                <li className="rounded-xl border border-dashed p-6 text-center text-sm text-slate-600">
                  {tab === "arsip"
                    ? "Belum ada kontraktor di arsip."
                    : "Tidak ada kontraktor aktif (semua sudah di arsip)."}
                </li>
              ) : null}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
