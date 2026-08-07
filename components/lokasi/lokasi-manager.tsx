"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { Lokasi } from "@/lib/database.types";
import { useProtectedAction } from "@/hooks/use-protected-action";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = {
  kontraktorId: string;
  kontraktorNama: string;
  initialRows?: Lokasi[];
  initialError?: string | null;
};

const empty = { alamat: "" };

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

export function LokasiManager({
  kontraktorId,
  kontraktorNama,
  initialRows = [],
  initialError = null,
}: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const runProtected = useProtectedAction();
  const [rows, setRows] = useState<Lokasi[]>(initialRows);
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(initialRows.length === 0 && !initialError);
  const [error, setError] = useState<string | null>(initialError);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { data, error: err } = await withTimeout(
        supabase
          .from("lokasi")
          .select("*")
          .eq("kontraktor_id", kontraktorId)
          .order("created_at", { ascending: false }),
        10000,
        "Load alamat proyek",
      );

      if (err) {
        setError(err.message);
        return;
      }
      setError(null);
      setRows(data ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat alamat proyek");
    } finally {
      setLoading(false);
    }
  }, [supabase, kontraktorId]);

  useEffect(() => {
    void load();
    const channel = supabase
      .channel(`lokasi-${kontraktorId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "lokasi" }, () => {
        void load();
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, kontraktorId, load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const alamat = form.alamat.trim();
    if (!alamat) return;

    const save = async () => {
      try {
        const nama = `${kontraktorNama} — Proyek ${rows.length + (editingId ? 0 : 1)}`;
        const payload = { alamat, kontraktor_id: kontraktorId };

        const result = editingId
          ? await withTimeout(
              supabase.from("lokasi").update({ alamat }).eq("id", editingId),
              10000,
              "Update alamat",
            )
          : await withTimeout(
              supabase.from("lokasi").insert({ ...payload, nama }),
              10000,
              "Tambah alamat",
            );

        if (result.error) {
          setSuccess(null);
          setError(result.error.message);
          return;
        }

        setError(null);
        setSuccess(editingId ? "Alamat proyek diperbarui." : "Alamat proyek ditambahkan.");
        setForm(empty);
        setEditingId(null);
        await load();
      } catch (err) {
        setSuccess(null);
        setError(err instanceof Error ? err.message : "Gagal menyimpan alamat proyek");
      }
    };

    if (editingId) {
      runProtected(save);
      return;
    }

    await save();
  }

  function remove(row: Lokasi) {
    runProtected(async () => {
      if (!confirm("Hapus alamat proyek ini?")) return;
      try {
        const { error: err } = await withTimeout(
          supabase.from("lokasi").delete().eq("id", row.id),
          10000,
          "Hapus alamat",
        );
        if (err) setError(err.message);
        else {
          setError(null);
          await load();
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal menghapus alamat proyek");
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-slate-50 px-5 py-4">
        <p className="text-sm text-black">Kontraktor</p>
        <p className="text-xl font-semibold text-black">{kontraktorNama}</p>
        <p className="mt-1 text-sm text-black">
          Satu nama kontraktor dapat memiliki beberapa alamat proyek.
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
        <section className="rounded-2xl border bg-white p-6 shadow-sm">
          <h2 className="font-semibold">
            {editingId ? "Edit Alamat Proyek" : "Tambah Alamat Proyek"}
          </h2>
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
            <label className="block text-sm font-medium">
              Alamat Proyek
              <textarea
                rows={3}
                className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                value={form.alamat}
                placeholder="Jl. Industri No. 12, Jakarta Selatan"
                onChange={(e) => setForm({ alamat: e.target.value })}
              />
            </label>
            <div className="flex gap-2">
              <button type="submit" className="rounded-xl bg-slate-200 px-4 py-2 text-sm text-black border border-slate-900">
                {editingId ? "Simpan" : "Tambah Alamat"}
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

        <section className="rounded-2xl border bg-white shadow-sm">
          <div className="border-b px-6 py-4">
            <h2 className="font-semibold">Alamat Proyek ({rows.length})</h2>
          </div>
          <div className="p-6">
            {loading ? (
              <p className="text-sm text-black">Memuat...</p>
            ) : rows.length === 0 ? (
              <p className="text-sm text-black">
                Belum ada alamat proyek. Tambahkan alamat pertama di form sebelah kiri.
              </p>
            ) : (
              <ul className="space-y-3">
                {rows.map((row, index) => (
                  <li
                    key={row.id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-xl border p-4"
                  >
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-black">
                        Proyek {index + 1}
                      </p>
                      <p className="mt-1 font-medium text-black">{row.alamat}</p>
                    </div>
                    <div className="flex gap-2">
                      <Link
                        href={`/proyek/${row.id}`}
                        className="rounded-lg border px-3 py-1 text-xs font-medium"
                      >
                        Penawaran
                      </Link>
                      <button
                        type="button"
                        onClick={() =>
                          runProtected(() => {
                            setEditingId(row.id);
                            setForm({ alamat: row.alamat });
                          })
                        }
                        className="rounded-lg border px-3 py-1 text-xs"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(row)}
                        className="rounded-lg border border-rose-200 px-3 py-1 text-xs text-black"
                      >
                        Hapus
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
