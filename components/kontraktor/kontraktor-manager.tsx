"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { Kontraktor } from "@/lib/database.types";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type KontraktorRow = Kontraktor & { lokasi_count: number };

const empty = { nama: "" };

export function KontraktorManager() {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [rows, setRows] = useState<KontraktorRow[]>([]);
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: err } = await supabase
      .from("kontraktor")
      .select("*")
      .order("created_at", { ascending: false });

    if (err) {
      setError(err.message);
      return;
    }

    const kontraktorList = data ?? [];
    const withCounts = await Promise.all(
      kontraktorList.map(async (row) => {
        const { count } = await supabase
          .from("lokasi")
          .select("id", { count: "exact", head: true })
          .eq("kontraktor_id", row.id);
        return { ...row, lokasi_count: count ?? 0 };
      }),
    );

    setError(null);
    setRows(withCounts);
  }, [supabase]);

  useEffect(() => {
    load().finally(() => setLoading(false));
    const channel = supabase
      .channel("kontraktor-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "kontraktor" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "lokasi" }, load)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const nama = form.nama.trim();
    if (!nama) return;

    const result = editingId
      ? await supabase.from("kontraktor").update({ nama }).eq("id", editingId)
      : await supabase.from("kontraktor").insert({ nama });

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
  }

  async function remove(row: KontraktorRow) {
    if (!confirm(`Hapus kontraktor "${row.nama}" beserta semua lokasi proyeknya?`)) return;
    const { error: err } = await supabase.from("kontraktor").delete().eq("id", row.id);
    if (err) setError(err.message);
    if (editingId === row.id) {
      setEditingId(null);
      setForm(empty);
    }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[320px_1fr]">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold">
          {editingId ? "Edit Nama Kontraktor" : "Tambah Kontraktor"}
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Cukup isi nama kontraktor. Alamat proyek ditambahkan setelah ini.
        </p>
        <form className="mt-4 space-y-3" onSubmit={submit}>
          {error ? (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </p>
          ) : null}
          {success ? (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
              {success}
            </p>
          ) : null}
          <label className="block text-sm font-medium text-slate-700">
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
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white"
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
          <h2 className="text-lg font-semibold">Daftar Kontraktor</h2>
          <p className="text-sm text-slate-500">
            Klik nama untuk kelola beberapa alamat proyek di bawah kontraktor tersebut.
          </p>
        </div>
        <div className="p-6">
          {loading ? (
            <p className="text-sm text-slate-500">Memuat...</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-slate-500">Belum ada kontraktor.</p>
          ) : (
            <ul className="space-y-3">
              {rows.map((row) => (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
                >
                  <div>
                    <Link
                      href={`/kontraktor/${row.id}`}
                      className="text-lg font-semibold text-slate-900 hover:underline"
                    >
                      {row.nama}
                    </Link>
                    <p className="mt-1 text-sm text-slate-500">
                      {row.lokasi_count} alamat proyek
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Link
                      href={`/kontraktor/${row.id}`}
                      className="rounded-lg border px-3 py-1.5 text-xs font-medium"
                    >
                      + Alamat Proyek
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(row.id);
                        setForm({ nama: row.nama });
                      }}
                      className="rounded-lg border px-3 py-1.5 text-xs"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(row)}
                      className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs text-rose-700"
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
  );
}
