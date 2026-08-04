"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { KetersediaanBahanPicker } from "@/components/pekerjaan/ketersediaan-bahan-picker";
import { StageStatusPicker } from "@/components/pekerjaan/stage-status-picker";
import { StatusBadge } from "@/components/ui/status-badge";
import type { Pekerjaan } from "@/lib/database.types";
import {
  loadStagesForPekerjaan,
  pesanBlokirUbahTahap,
  statusBolehDipilih,
  tahapStageBolehDiubah,
  type PekerjaanStages,
  type StageTable,
  updateStageStatus,
} from "@/lib/pekerjaan-stages";
import { labelTipePekerjaan, type KetersediaanBahan, type StatusTahap, type TipePekerjaan } from "@/lib/workflow";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = {
  lokasiId: string;
  alamatProyek: string;
  kontraktorNama: string;
  kontraktorId: string;
};

const emptyForm = { nama: "", tipe: "jasa" as TipePekerjaan };

const JASA_BAHAN_LABELS: { key: keyof PekerjaanStages; label: string; table: StageTable }[] = [
  { key: "gambarKerja", label: "Gambar Kerja", table: "gambar_kerja" },
  { key: "perakitan", label: "Perakitan", table: "perakitan" },
  { key: "pemasangan", label: "Pemasangan", table: "pemasangan" },
  { key: "finishing", label: "Finishing", table: "finishing" },
];

export function PekerjaanListManager({
  lokasiId,
  alamatProyek,
  kontraktorNama,
  kontraktorId,
}: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [pekerjaan, setPekerjaan] = useState<Pekerjaan[]>([]);
  const [stagesByPekerjaan, setStagesByPekerjaan] = useState<Record<string, PekerjaanStages>>({});
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: err } = await supabase
      .from("pekerjaan")
      .select("*")
      .eq("lokasi_id", lokasiId)
      .order("created_at", { ascending: true });

    if (err) {
      setError(err.message);
      return;
    }

    const list = data ?? [];
    setError(null);
    setPekerjaan(list);

    const stageEntries = await Promise.all(
      list.map(async (item) => [
        item.id,
        await loadStagesForPekerjaan(supabase, item.id, item.tipe),
      ] as const),
    );
    setStagesByPekerjaan(Object.fromEntries(stageEntries));
  }, [supabase, lokasiId]);

  useEffect(() => {
    load().finally(() => setLoading(false));
    const ch = supabase
      .channel(`pekerjaan-list-${lokasiId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "pekerjaan" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "pengerjaan_jasa" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "gambar_kerja" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "perakitan" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "pemasangan" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "finishing" }, load)
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [supabase, lokasiId, load]);

  async function ensureDownpayment() {
    const { data: existing } = await supabase
      .from("downpayment")
      .select("id")
      .eq("lokasi_id", lokasiId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (existing) return existing.id;

    const { data: created, error: err } = await supabase
      .from("downpayment")
      .insert({
        lokasi_id: lokasiId,
        jumlah: 0,
        jumlah_target: 0,
        keterangan: "Downpayment default proyek",
      })
      .select("id")
      .single();

    if (err) throw new Error(err.message);
    return created.id;
  }

  async function updateStageStatusForItem(
    item: Pekerjaan,
    stageKey: keyof PekerjaanStages,
    table: StageTable,
    stageId: string,
    status: StatusTahap,
  ) {
    const stages = stagesByPekerjaan[item.id] ?? {};
    const current = stages[stageKey]?.status;
    if (
      !current ||
      !tahapStageBolehDiubah(item.tipe, item.tahap_saat_ini, stageKey, stages) ||
      !statusBolehDipilih(current, status)
    ) {
      return;
    }

    const { error: err } = await updateStageStatus(supabase, table, stageId, status);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  }

  async function updateKetersediaanBahan(item: Pekerjaan, value: KetersediaanBahan) {
    const { error: err } = await supabase
      .from("pekerjaan")
      .update({ ketersediaan_bahan: value })
      .eq("id", item.id);
    if (err) setError(err.message);
    else await load();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const nama = form.nama.trim();
    if (!nama) return;

    try {
      const downpaymentId = await ensureDownpayment();
      const { error: insertError } = await supabase.from("pekerjaan").insert({
        lokasi_id: lokasiId,
        downpayment_id: downpaymentId,
        nama,
        tipe: form.tipe,
        ...(form.tipe === "jasa_bahan" ? { ketersediaan_bahan: "belum" as const } : {}),
      });
      if (insertError) {
        setSuccess(null);
        setError(insertError.message);
        return;
      }

      setError(null);
      setSuccess("Pekerjaan ditambahkan ke list.");
      setForm(emptyForm);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan pekerjaan.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-slate-50 px-5 py-4">
        <p className="text-sm text-slate-500">Kontraktor · {kontraktorNama}</p>
        <p className="mt-1 text-lg font-semibold text-black">{alamatProyek}</p>
        <p className="mt-1 text-sm text-slate-600">
          Kelola list pekerjaan untuk proyek ini.
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 text-black shadow-sm">
          <h2 className="font-semibold text-black">Tambah Pekerjaan</h2>
          <form className="mt-4 space-y-3 text-black" onSubmit={submit}>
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
            <label className="block text-sm font-medium text-black">
              Nama Pekerjaan
              <input
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-black"
                value={form.nama}
                placeholder="Pagar besi, kanopi, railing..."
                onChange={(e) => setForm({ ...form, nama: e.target.value })}
              />
            </label>
            <label className="block text-sm font-medium text-black">
              Tipe
              <select
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-black"
                value={form.tipe}
                onChange={(e) =>
                  setForm({ ...form, tipe: e.target.value as TipePekerjaan })
                }
              >
                <option value="jasa">Jasa</option>
                <option value="jasa_bahan">Jasa + Bahan</option>
              </select>
            </label>
            <div className="pt-1">
              <button type="submit" className="rounded-xl bg-slate-900 px-4 py-2 text-sm text-white">
                Tambah ke List
              </button>
            </div>
          </form>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white text-black shadow-sm">
          <div className="border-b border-slate-200 px-6 py-4">
            <h2 className="font-semibold text-black">List Pekerjaan ({pekerjaan.length})</h2>
            <p className="text-sm text-slate-500">Kelola status tahap langsung dari list</p>
          </div>
          <div className="p-6">
            {loading ? (
              <p className="text-sm text-slate-500">Memuat...</p>
            ) : pekerjaan.length === 0 ? (
              <p className="text-sm text-slate-500">
                Belum ada pekerjaan. Tambahkan item pertama di form sebelah kiri.
              </p>
            ) : (
              <ul className="space-y-4">
                {pekerjaan.map((item, index) => {
                  const stages = stagesByPekerjaan[item.id] ?? {};
                  return (
                    <li key={item.id} className="rounded-xl border p-4">
                      <div>
                        <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                          #{index + 1}
                        </p>
                        <p className="mt-1 text-lg font-semibold text-black">{item.nama}</p>
                        <div className="mt-2">
                          <StatusBadge status={labelTipePekerjaan(item.tipe)} />
                        </div>
                      </div>

                      <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                        {item.tipe === "jasa_bahan" ? (
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <p className="text-sm font-medium text-black">Ketersediaan Bahan</p>
                            <KetersediaanBahanPicker
                              compact
                              value={item.ketersediaan_bahan}
                              onChange={(value) => updateKetersediaanBahan(item, value)}
                            />
                          </div>
                        ) : null}

                        {item.tipe === "jasa" && stages.pengerjaanJasa ? (
                          <StageRow
                            label="Pengerjaan Jasa"
                            status={stages.pengerjaanJasa.status}
                            onChange={(status) =>
                              updateStageStatusForItem(
                                item,
                                "pengerjaanJasa",
                                "pengerjaan_jasa",
                                stages.pengerjaanJasa!.id,
                                status,
                              )
                            }
                          />
                        ) : null}

                        {item.tipe === "jasa_bahan"
                          ? JASA_BAHAN_LABELS.map(({ key, label, table }) => {
                              const stage = stages[key];
                              if (!stage) return null;
                              const bolehDiubah = tahapStageBolehDiubah(
                                item.tipe,
                                item.tahap_saat_ini,
                                key,
                                stages,
                              );
                              const pesanBlokir = pesanBlokirUbahTahap(
                                item.tipe,
                                item.tahap_saat_ini,
                                key,
                                stages,
                              );
                              return (
                                <StageRow
                                  key={key}
                                  label={label}
                                  status={stage.status}
                                  disabled={!bolehDiubah}
                                  hint={pesanBlokir}
                                  onChange={(status) =>
                                    updateStageStatusForItem(item, key, table, stage.id, status)
                                  }
                                />
                              );
                            })
                          : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>

      <Link
        href={`/kontraktor/${kontraktorId}`}
        className="inline-block text-sm text-slate-600 hover:underline"
      >
        ← Kembali ke alamat proyek kontraktor
      </Link>
    </div>
  );
}

function StageRow({
  label,
  status,
  onChange,
  disabled = false,
  hint,
}: {
  label: string;
  status: StatusTahap;
  onChange: (status: StatusTahap) => void;
  disabled?: boolean;
  hint?: string | null;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className={`text-sm font-medium ${disabled ? "text-slate-400" : "text-black"}`}>
          {label}
        </p>
        {hint ? <p className="text-xs text-slate-400">{hint}</p> : null}
      </div>
      <StageStatusPicker value={status} onChange={onChange} compact disabled={disabled} />
    </div>
  );
}
