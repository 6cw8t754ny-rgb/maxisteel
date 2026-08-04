"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { StatusBadge } from "@/components/ui/status-badge";
import type { Downpayment, Pekerjaan } from "@/lib/database.types";
import { formatCurrency } from "@/lib/format";
import { labelTipePekerjaan, type TipePekerjaan } from "@/lib/workflow";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = { lokasiId: string };

export function LokasiDetailPanels({ lokasiId }: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [downpayments, setDownpayments] = useState<Downpayment[]>([]);
  const [pekerjaan, setPekerjaan] = useState<Pekerjaan[]>([]);
  const [dpForm, setDpForm] = useState({ jumlah: "", jumlah_target: "", keterangan: "" });
  const [pkForm, setPkForm] = useState({ nama: "", tipe: "jasa" as TipePekerjaan, downpayment_id: "" });
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [dpRes, pkRes] = await Promise.all([
      supabase.from("downpayment").select("*").eq("lokasi_id", lokasiId).order("created_at", { ascending: false }),
      supabase.from("pekerjaan").select("*").eq("lokasi_id", lokasiId).order("created_at", { ascending: false }),
    ]);
    if (dpRes.error) setError(dpRes.error.message);
    else setDownpayments(dpRes.data ?? []);
    if (pkRes.error) setError(pkRes.error.message);
    else setPekerjaan(pkRes.data ?? []);
  }, [supabase, lokasiId]);

  useEffect(() => {
    load();
    const ch = supabase
      .channel(`lokasi-detail-${lokasiId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "downpayment" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "pekerjaan" }, load)
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [supabase, lokasiId, load]);

  useEffect(() => {
    if (downpayments.length > 0 && !pkForm.downpayment_id) {
      setPkForm((f) => ({ ...f, downpayment_id: downpayments[0].id }));
    }
  }, [downpayments, pkForm.downpayment_id]);

  async function addDownpayment(e: React.FormEvent) {
    e.preventDefault();
    const { error: err } = await supabase.from("downpayment").insert({
      lokasi_id: lokasiId,
      jumlah: Number(dpForm.jumlah),
      jumlah_target: Number(dpForm.jumlah_target),
      keterangan: dpForm.keterangan,
    });
    if (err) setError(err.message);
    else {
      setDpForm({ jumlah: "", jumlah_target: "", keterangan: "" });
      await load();
    }
  }

  async function addPekerjaan(e: React.FormEvent) {
    e.preventDefault();
    if (!pkForm.downpayment_id) {
      setError("Buat downpayment terlebih dahulu.");
      return;
    }
    const { error: err } = await supabase.from("pekerjaan").insert({
      lokasi_id: lokasiId,
      downpayment_id: pkForm.downpayment_id,
      nama: pkForm.nama.trim(),
      tipe: pkForm.tipe,
      invoice: "belum",
      pelunasan_pembayaran: "belum",
    });
    if (err) setError(err.message);
    else {
      setPkForm({ nama: "", tipe: "jasa", downpayment_id: pkForm.downpayment_id });
      await load();
    }
  }

  return (
    <div className="space-y-8">
      {error ? <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-black">{error}</p> : null}

      <section className="rounded-2xl border bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold">Downpayment</h2>
        <form className="mt-4 grid gap-3 sm:grid-cols-3" onSubmit={addDownpayment}>
          <Field label="Jumlah Terbayar (Rp)" value={dpForm.jumlah} onChange={(v) => setDpForm({ ...dpForm, jumlah: v })} type="number" />
          <Field label="Target DP (Rp)" value={dpForm.jumlah_target} onChange={(v) => setDpForm({ ...dpForm, jumlah_target: v })} type="number" />
          <Field label="Keterangan" value={dpForm.keterangan} onChange={(v) => setDpForm({ ...dpForm, keterangan: v })} />
          <div className="sm:col-span-3">
            <button type="submit" className="rounded-xl bg-slate-200 px-4 py-2 text-sm text-black border border-slate-900">Tambah Downpayment</button>
          </div>
        </form>
        <ul className="mt-6 space-y-3">
          {downpayments.map((dp) => (
            <li key={dp.id} className="rounded-xl border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{formatCurrency(dp.jumlah)} / {formatCurrency(dp.jumlah_target)}</span>
                <StatusBadge status={dp.status} />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold">Pekerjaan</h2>
        <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={addPekerjaan}>
          <Field label="Nama Pekerjaan" value={pkForm.nama} onChange={(v) => setPkForm({ ...pkForm, nama: v })} />
          <label className="block text-sm font-medium">
            Tipe
            <select className="mt-1 w-full rounded-xl border px-3 py-2 text-sm" value={pkForm.tipe} onChange={(e) => setPkForm({ ...pkForm, tipe: e.target.value as TipePekerjaan })}>
              <option value="jasa">Jasa</option>
              <option value="jasa_bahan">Jasa + Bahan</option>
            </select>
          </label>
          <label className="block text-sm font-medium sm:col-span-2">
            Downpayment
            <select className="mt-1 w-full rounded-xl border px-3 py-2 text-sm" value={pkForm.downpayment_id} onChange={(e) => setPkForm({ ...pkForm, downpayment_id: e.target.value })}>
              {downpayments.map((dp) => (
                <option key={dp.id} value={dp.id}>
                  {formatCurrency(dp.jumlah)} / {formatCurrency(dp.jumlah_target)}
                </option>
              ))}
            </select>
          </label>
          <div className="sm:col-span-2">
            <button type="submit" className="rounded-xl bg-slate-200 px-4 py-2 text-sm text-black border border-slate-900">Buat Pekerjaan</button>
          </div>
        </form>
        <ul className="mt-6 space-y-3">
          {pekerjaan.map((pk) => (
            <li key={pk.id} className="rounded-xl border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/proyek/${pk.lokasi_id}`} className="font-medium hover:underline">{pk.nama}</Link>
                <span className="text-sm text-black">{labelTipePekerjaan(pk.tipe)}</span>
              </div>
              <Link href={`/proyek/${pk.lokasi_id}`} className="mt-2 inline-block text-sm text-black hover:underline">
                Kelola tahap →
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Field({ label, value, onChange, type = "text" }: { label: string; value: string; onChange: (v: string) => void; type?: string }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <input type={type} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
