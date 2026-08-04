import { persentaseDariStatus, type StatusTahap, type TahapPekerjaan, type TipePekerjaan, labelTahap, tahapBerikutnya } from "@/lib/workflow";
import type { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Supabase = ReturnType<typeof createSupabaseBrowserClient>;

export type StageInfo = {
  id: string;
  status: StatusTahap;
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

const LABEL_STAGE: Record<keyof PekerjaanStages, string> = {
  gambarKerja: "Gambar Kerja",
  perakitan: "Perakitan",
  pemasangan: "Pemasangan",
  finishing: "Finishing",
  pengerjaanJasa: "Pengerjaan Jasa",
};

const STAGE_KEY_TO_TAHAP: Partial<Record<keyof PekerjaanStages, TahapPekerjaan>> = {
  gambarKerja: "gambar_kerja",
  perakitan: "perakitan",
  pemasangan: "pemasangan",
  finishing: "finishing",
  pengerjaanJasa: "pengerjaan",
};

const TAHAP_PROSES_JASA_BAHAN: TahapPekerjaan[] = [
  "gambar_kerja",
  "perakitan",
  "pemasangan",
  "finishing",
];

const URUTAN_STATUS: StatusTahap[] = ["menunggu", "proses", "lengkap"];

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
    supabase.from("perakitan").select("id, status").eq("pekerjaan_id", pekerjaanId).maybeSingle(),
    supabase.from("pemasangan").select("id, status").eq("pekerjaan_id", pekerjaanId).maybeSingle(),
    supabase.from("finishing").select("id, status").eq("pekerjaan_id", pekerjaanId).maybeSingle(),
  ]);

  return {
    gambarKerja: gk.data ? { id: gk.data.id, status: gk.data.status } : undefined,
    perakitan: pr.data ? { id: pr.data.id, status: pr.data.status } : undefined,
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

/** Status hanya boleh maju (tidak bisa undo ke status sebelumnya). */
export function statusBolehDipilih(current: StatusTahap, target: StatusTahap): boolean {
  if (current === "lengkap") return false;
  const currentIdx = URUTAN_STATUS.indexOf(current);
  const targetIdx = URUTAN_STATUS.indexOf(target);
  return targetIdx >= currentIdx;
}

/** Tahap hanya boleh diubah jika belum Selesai dan belum dilewati. */
export function tahapStageBolehDiubah(
  tipe: TipePekerjaan,
  tahapSaatIni: TahapPekerjaan,
  stageKey: keyof PekerjaanStages,
  stages: PekerjaanStages,
): boolean {
  const stage = stages[stageKey];
  if (!stage) return false;
  if (stage.status === "lengkap") return false;

  if (tipe === "jasa") return stageKey === "pengerjaanJasa";

  const tahapStage = STAGE_KEY_TO_TAHAP[stageKey];
  if (tahapStage) {
    const idxSaatIni = TAHAP_PROSES_JASA_BAHAN.indexOf(tahapSaatIni);
    const idxStage = TAHAP_PROSES_JASA_BAHAN.indexOf(tahapStage);
    if (idxSaatIni !== -1 && idxStage !== -1 && idxStage < idxSaatIni) return false;
  }

  const index = URUTAN_JASA_BAHAN.indexOf(stageKey);
  if (index === -1) return false;
  if (index === 0) return true;

  for (let i = 0; i < index; i++) {
    const prev = stages[URUTAN_JASA_BAHAN[i]];
    if (prev?.status !== "lengkap") return false;
  }
  return true;
}

export function pesanBlokirUbahTahap(
  tipe: TipePekerjaan,
  tahapSaatIni: TahapPekerjaan,
  stageKey: keyof PekerjaanStages,
  stages: PekerjaanStages,
): string | null {
  const stage = stages[stageKey];
  if (stage?.status === "lengkap") {
    return "Status sudah Selesai dan tidak dapat diubah.";
  }

  if (tipe === "jasa_bahan") {
    const tahapStage = STAGE_KEY_TO_TAHAP[stageKey];
    if (tahapStage) {
      const idxSaatIni = TAHAP_PROSES_JASA_BAHAN.indexOf(tahapSaatIni);
      const idxStage = TAHAP_PROSES_JASA_BAHAN.indexOf(tahapStage);
      if (idxSaatIni !== -1 && idxStage !== -1 && idxStage < idxSaatIni) {
        return "Tahap ini sudah dilewati dan tidak dapat diubah.";
      }
    }
  }

  if (tahapStageBolehDiubah(tipe, tahapSaatIni, stageKey, stages)) return null;

  for (const prevKey of URUTAN_JASA_BAHAN) {
    if (prevKey === stageKey) break;
    if (stages[prevKey]?.status !== "lengkap") {
      return `Selesaikan ${LABEL_STAGE[prevKey]} terlebih dahulu.`;
    }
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

  switch (table) {
    case "pengerjaan_jasa":
      return supabase.from("pengerjaan_jasa").update({ persentase, status }).eq("id", id);
    case "gambar_kerja":
      return supabase.from("gambar_kerja").update({ persentase, status }).eq("id", id);
    case "perakitan":
      return supabase.from("perakitan").update({ persentase, status }).eq("id", id);
    case "pemasangan":
      return supabase.from("pemasangan").update({ persentase, status }).eq("id", id);
    case "finishing":
      return supabase.from("finishing").update({ persentase, status }).eq("id", id);
  }
}
