"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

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
import {
  labelTipePerakitan,
  type KetersediaanBahan,
  type StatusTahap,
  type TipePerakitan,
} from "@/lib/workflow";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = { pekerjaanId: string };

export function WorkflowPanel({ pekerjaanId }: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [pekerjaan, setPekerjaan] = useState<Pekerjaan | null>(null);
  const [stages, setStages] = useState<PekerjaanStages>({});
  const [perakitanTipe, setPerakitanTipe] = useState<TipePerakitan>("workshop");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data: pk, error: pkErr } = await supabase
      .from("pekerjaan")
      .select("*")
      .eq("id", pekerjaanId)
      .maybeSingle();

    if (pkErr || !pk) {
      setError(pkErr?.message ?? "Pekerjaan tidak ditemukan");
      return;
    }

    setPekerjaan(pk);
    setStages(await loadStagesForPekerjaan(supabase, pekerjaanId, pk.tipe));

    if (pk.tipe === "jasa_bahan") {
      const { data: pr } = await supabase
        .from("perakitan")
        .select("tipe")
        .eq("pekerjaan_id", pekerjaanId)
        .maybeSingle();
      if (pr?.tipe) setPerakitanTipe(pr.tipe);
    }

    setError(null);
  }, [supabase, pekerjaanId]);

  useEffect(() => {
    load();
    const ch = supabase
      .channel(`workflow-${pekerjaanId}`)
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
  }, [supabase, pekerjaanId, load]);

  async function updateStatus(
    table: StageTable,
    stageKey: keyof PekerjaanStages,
    id: string,
    status: StatusTahap,
  ) {
    if (
      !pekerjaan ||
      !tahapStageBolehDiubah(pekerjaan.tipe, pekerjaan.tahap_saat_ini, stageKey, stages)
    ) {
      return;
    }

    const current = stages[stageKey]?.status;
    if (!current || !statusBolehDipilih(current, status)) return;

    const { error: err } = await updateStageStatus(supabase, table, id, status);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  }

  async function updatePerakitanTipe(id: string, tipe: TipePerakitan) {
    const { error: err } = await supabase.from("perakitan").update({ tipe }).eq("id", id);
    if (err) setError(err.message);
    else await load();
  }

  async function updateKetersediaanBahan(value: KetersediaanBahan) {
    const { error: err } = await supabase
      .from("pekerjaan")
      .update({ ketersediaan_bahan: value })
      .eq("id", pekerjaanId);
    if (err) setError(err.message);
    else await load();
  }

  if (!pekerjaan) {
    return <p className="text-sm text-slate-500">Memuat workflow...</p>;
  }

  return (
    <div className="space-y-6">
      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </p>
      ) : null}

      {pekerjaan.tipe === "jasa" && stages.pengerjaanJasa ? (
        <StageCard
          title="Pengerjaan Jasa"
          status={stages.pengerjaanJasa.status}
          onChange={(status) =>
            updateStatus("pengerjaan_jasa", "pengerjaanJasa", stages.pengerjaanJasa!.id, status)
          }
        />
      ) : null}

      {pekerjaan.tipe === "jasa_bahan" ? (
        <>
          <section className="rounded-2xl border bg-white p-6 text-black shadow-sm">
            <h3 className="font-semibold text-black">Ketersediaan Bahan</h3>
            <div className="mt-4">
              <KetersediaanBahanPicker
                value={pekerjaan.ketersediaan_bahan}
                onChange={updateKetersediaanBahan}
              />
            </div>
          </section>

          {stages.gambarKerja ? (
            <StageCard
              title="Gambar Kerja"
              status={stages.gambarKerja.status}
              onChange={(status) =>
                updateStatus("gambar_kerja", "gambarKerja", stages.gambarKerja!.id, status)
              }
            />
          ) : null}

          {stages.perakitan ? (
            <StageCard
              title="Perakitan"
              subtitle={labelTipePerakitan(perakitanTipe)}
              status={stages.perakitan.status}
              disabled={!tahapStageBolehDiubah(pekerjaan.tipe, pekerjaan.tahap_saat_ini, "perakitan", stages)}
              hint={pesanBlokirUbahTahap(pekerjaan.tipe, pekerjaan.tahap_saat_ini, "perakitan", stages)}
              onChange={(status) =>
                updateStatus("perakitan", "perakitan", stages.perakitan!.id, status)
              }
              extra={
                tahapStageBolehDiubah(pekerjaan.tipe, pekerjaan.tahap_saat_ini, "perakitan", stages) ? (
                  <label className="mt-3 block text-sm font-medium text-black">
                    Lokasi perakitan
                    <select
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-black sm:w-auto"
                      value={perakitanTipe}
                      onChange={(e) =>
                        updatePerakitanTipe(stages.perakitan!.id, e.target.value as TipePerakitan)
                      }
                    >
                      <option value="lokasi">Di Lokasi</option>
                      <option value="workshop">Di Workshop</option>
                    </select>
                  </label>
                ) : null
              }
            />
          ) : null}

          {stages.pemasangan ? (
            <StageCard
              title="Pemasangan"
              status={stages.pemasangan.status}
              disabled={!tahapStageBolehDiubah(pekerjaan.tipe, pekerjaan.tahap_saat_ini, "pemasangan", stages)}
              hint={pesanBlokirUbahTahap(pekerjaan.tipe, pekerjaan.tahap_saat_ini, "pemasangan", stages)}
              onChange={(status) =>
                updateStatus("pemasangan", "pemasangan", stages.pemasangan!.id, status)
              }
            />
          ) : null}

          {stages.finishing ? (
            <StageCard
              title="Finishing"
              status={stages.finishing.status}
              disabled={!tahapStageBolehDiubah(pekerjaan.tipe, pekerjaan.tahap_saat_ini, "finishing", stages)}
              hint={pesanBlokirUbahTahap(pekerjaan.tipe, pekerjaan.tahap_saat_ini, "finishing", stages)}
              onChange={(status) =>
                updateStatus("finishing", "finishing", stages.finishing!.id, status)
              }
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function StageCard({
  title,
  subtitle,
  status,
  onChange,
  extra,
  disabled = false,
  hint,
}: {
  title: string;
  subtitle?: string;
  status: StatusTahap;
  onChange: (status: StatusTahap) => void;
  extra?: ReactNode;
  disabled?: boolean;
  hint?: string | null;
}) {
  return (
    <section
      className={`rounded-2xl border bg-white p-6 shadow-sm ${disabled ? "opacity-75" : ""}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className={`font-semibold ${disabled ? "text-slate-400" : "text-black"}`}>{title}</h3>
          {subtitle ? <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p> : null}
          {hint ? <p className="mt-1 text-sm text-slate-400">{hint}</p> : null}
        </div>
        <StatusBadge status={status} variant="tahap" />
      </div>
      <div className="mt-4">
        <StageStatusPicker value={status} onChange={onChange} disabled={disabled} />
      </div>
      {extra}
    </section>
  );
}
