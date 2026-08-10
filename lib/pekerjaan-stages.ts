import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { persentaseDariStatus, type StatusTahap, type TahapPekerjaan, type TipePekerjaan, type TipePerakitan, labelTahap, tahapBerikutnya } from "@/lib/workflow";

type Supabase = SupabaseClient<Database>;

export type StageInfo = {
  id: string;
  status: StatusTahap;
  /** Hanya untuk tahap perakitan. */
  tipe?: TipePerakitan;
};

export type PekerjaanStages = {
  gambarKerja?: StageInfo;
  perakitan?: StageInfo;
  pemasangan?: StageInfo;
  finishing?: StageInfo;
  pengerjaanJasa?: StageInfo;
};

export const URUTAN_JASA_BAHAN: (keyof PekerjaanStages)[] = [
  "gambarKerja",
  "perakitan",
  "pemasangan",
  "finishing",
];

export type StageTable =
  | "pengerjaan_jasa"
  | "gambar_kerja"
  | "perakitan"
  | "pemasangan"
  | "finishing";

export async function ensureJasaBahanStages(supabase: Supabase, pekerjaanId: string) {
  const checks = await Promise.all([
    supabase.from("gambar_kerja").select("id").eq("pekerjaan_id", pekerjaanId).maybeSingle(),
    supabase.from("perakitan").select("id").eq("pekerjaan_id", pekerjaanId).maybeSingle(),
    supabase.from("pemasangan").select("id").eq("pekerjaan_id", pekerjaanId).maybeSingle(),
    supabase.from("finishing").select("id").eq("pekerjaan_id", pekerjaanId).maybeSingle(),
  ]);

  if (!checks[0].data) {
    await supabase.from("gambar_kerja").insert({ pekerjaan_id: pekerjaanId, persentase: 0 });
  }
  if (!checks[1].data) {
    await supabase.from("perakitan").insert({
      pekerjaan_id: pekerjaanId,
      tipe: "workshop",
      persentase: 0,
    });
  }
  if (!checks[2].data) {
    await supabase.from("pemasangan").insert({ pekerjaan_id: pekerjaanId, persentase: 0 });
  }
  if (!checks[3].data) {
    await supabase.from("finishing").insert({ pekerjaan_id: pekerjaanId, persentase: 0 });
  }
}

export async function loadStagesForPekerjaan(
  supabase: Supabase,
  pekerjaanId: string,
  tipe: "jasa" | "jasa_bahan",
): Promise<PekerjaanStages> {
  if (tipe === "jasa") {
    let { data } = await supabase
      .from("pengerjaan_jasa")
      .select("id, status")
      .eq("pekerjaan_id", pekerjaanId)
      .maybeSingle();

    if (!data) {
      await supabase.from("pengerjaan_jasa").insert({ pekerjaan_id: pekerjaanId, persentase: 0 });
      ({ data } = await supabase
        .from("pengerjaan_jasa")
        .select("id, status")
        .eq("pekerjaan_id", pekerjaanId)
        .maybeSingle());
    }

    return data ? { pengerjaanJasa: { id: data.id, status: data.status } } : {};
  }

  await ensureJasaBahanStages(supabase, pekerjaanId);

  const [gk, pr, pm, fn] = await Promise.all([
    supabase.from("gambar_kerja").select("id, status").eq("pekerjaan_id", pekerjaanId).maybeSingle(),
    supabase.from("perakitan").select("id, status, tipe").eq("pekerjaan_id", pekerjaanId).maybeSingle(),
    supabase.from("pemasangan").select("id, status").eq("pekerjaan_id", pekerjaanId).maybeSingle(),
    supabase.from("finishing").select("id, status").eq("pekerjaan_id", pekerjaanId).maybeSingle(),
  ]);

  return {
    gambarKerja: gk.data ? { id: gk.data.id, status: gk.data.status } : undefined,
    perakitan: pr.data
      ? { id: pr.data.id, status: pr.data.status, tipe: pr.data.tipe }
      : undefined,
    pemasangan: pm.data ? { id: pm.data.id, status: pm.data.status } : undefined,
    finishing: fn.data ? { id: fn.data.id, status: fn.data.status } : undefined,
  };
}

/** Status tahap proses yang terkait dengan tahap_saat_ini pekerjaan. */
export function statusUntukTahapSaatIni(
  tipe: TipePekerjaan,
  tahapSaatIni: TahapPekerjaan,
  stages: PekerjaanStages,
): StatusTahap | null {
  if (tipe === "jasa") {
    if (tahapSaatIni === "pengerjaan") return stages.pengerjaanJasa?.status ?? null;
    return null;
  }

  switch (tahapSaatIni) {
    case "gambar_kerja":
      return stages.gambarKerja?.status ?? null;
    case "perakitan":
      return stages.perakitan?.status ?? null;
    case "pemasangan":
      return stages.pemasangan?.status ?? null;
    case "finishing":
      return stages.finishing?.status ?? null;
    default:
      return null;
  }
}

/** Boleh lanjut hanya jika tahap proses saat ini sudah Selesai. */
export function bolehLanjutKeTahapBerikutnya(
  tipe: TipePekerjaan,
  tahapSaatIni: TahapPekerjaan,
  stages: PekerjaanStages,
): boolean {
  const next = tahapBerikutnya(tipe, tahapSaatIni);
  if (!next) return false;

  const status = statusUntukTahapSaatIni(tipe, tahapSaatIni, stages);
  if (status === null) return true;
  return status === "lengkap";
}

export function pesanBlokirLanjutTahap(
  tipe: TipePekerjaan,
  tahapSaatIni: TahapPekerjaan,
  stages: PekerjaanStages,
): string | null {
  const next = tahapBerikutnya(tipe, tahapSaatIni);
  if (!next) return null;
  if (bolehLanjutKeTahapBerikutnya(tipe, tahapSaatIni, stages)) return null;

  return `Set tahap ${labelTahap(tahapSaatIni)} ke Selesai terlebih dahulu untuk lanjut ke ${labelTahap(next)}.`;
}

export function statusBolehDipilih(_current: StatusTahap, _target: StatusTahap): boolean {
  return true;
}

/**
 * Alur jasa+bahan: gambar (Drafter) → perakitan → pemasangan → finishing (Produksi).
 * Tidak boleh loncat / isi progres tahap berikutnya sebelum sebelumnya Selesai.
 */
export function tahapStageBolehDiubah(
  tipe: TipePekerjaan,
  _tahapSaatIni: TahapPekerjaan,
  stageKey: keyof PekerjaanStages,
  stages: PekerjaanStages,
): boolean {
  if (!stages[stageKey]) return false;
  if (tipe !== "jasa_bahan") return true;

  if (stageKey === "gambarKerja") return false; // hanya via Gambar Drafter
  if (stageKey === "perakitan") {
    return stages.gambarKerja?.status === "lengkap";
  }
  if (stageKey === "pemasangan") {
    return stages.perakitan?.status === "lengkap";
  }
  if (stageKey === "finishing") {
    return stages.pemasangan?.status === "lengkap";
  }
  return true;
}

export function pesanBlokirUbahTahap(
  tipe: TipePekerjaan,
  _tahapSaatIni: TahapPekerjaan,
  stageKey: keyof PekerjaanStages,
  stages: PekerjaanStages,
): string | null {
  if (tipe !== "jasa_bahan") return null;
  if (stageKey === "gambarKerja") {
    return "Gambar Kerja hanya diubah di dashboard Gambar Drafter.";
  }
  if (stageKey === "perakitan" && stages.gambarKerja?.status !== "lengkap") {
    return "Selesaikan Gambar Kerja di Gambar Drafter dulu sebelum Perakitan.";
  }
  if (stageKey === "pemasangan" && stages.perakitan?.status !== "lengkap") {
    return "Set Perakitan ke Selesai dulu sebelum Pemasangan.";
  }
  if (stageKey === "finishing" && stages.pemasangan?.status !== "lengkap") {
    return "Set Pemasangan ke Selesai dulu sebelum Finishing.";
  }
  return null;
}

export async function updateStageStatus(
  supabase: Supabase,
  table: StageTable,
  id: string,
  status: StatusTahap,
) {
  const persentase = persentaseDariStatus(status);

  let result;
  switch (table) {
    case "pengerjaan_jasa":
      result = await supabase
        .from("pengerjaan_jasa")
        .update({ persentase, status })
        .eq("id", id);
      break;
    case "gambar_kerja":
      result = await supabase
        .from("gambar_kerja")
        .update({ persentase, status })
        .eq("id", id);
      break;
    case "perakitan":
      result = await supabase
        .from("perakitan")
        .update({ persentase, status })
        .eq("id", id);
      break;
    case "pemasangan":
      result = await supabase
        .from("pemasangan")
        .update({ persentase, status })
        .eq("id", id);
      break;
    case "finishing":
      result = await supabase
        .from("finishing")
        .update({ persentase, status })
        .eq("id", id);
      break;
  }

  if (result.error) return result;

  // Sync antrian jadwal tim tukang saat gambar/finishing berubah
  if (table === "gambar_kerja" || table === "finishing") {
    const { markJadwalSiapAndReschedule, rescheduleAllJadwal } = await import(
      "@/lib/jadwal-reschedule"
    );
    const { data: row } = await supabase
      .from(table)
      .select("pekerjaan_id")
      .eq("id", id)
      .maybeSingle();
    if (row?.pekerjaan_id) {
      if (table === "gambar_kerja" && status === "lengkap") {
        await markJadwalSiapAndReschedule(supabase, row.pekerjaan_id);
      } else {
        await rescheduleAllJadwal(supabase);
      }
    }
  }

  return result;
}
