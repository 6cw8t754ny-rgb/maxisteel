import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { todayLocalISO } from "@/lib/format";
import {
  jobSiapJadwal,
  scheduleJobs,
  type JadwalJobInput,
  type JenisTimTukang,
  type TimTukang,
  type TipeJadwalPekerjaan,
} from "@/lib/jadwal-produksi";
import type { StatusTahap } from "@/lib/workflow";

type Client = SupabaseClient<Database>;

function clearJadwalFields() {
  return {
    tim_tukang_id: null as string | null,
    tim_las_id: null as string | null,
    tim_finishing_id: null as string | null,
    mulai_rencana: null as string | null,
    selesai_rencana: null as string | null,
    mulai_las: null as string | null,
    selesai_las: null as string | null,
    mulai_finishing: null as string | null,
    selesai_finishing: null as string | null,
  };
}

/** Hitung ulang tanggal dari tim yang dipilih user (tidak auto-pilih tim). */
export async function rescheduleAllJadwal(supabase: Client): Promise<{ error: string | null }> {
  const [timRes, pkRes, gkRes, finRes] = await Promise.all([
    supabase.from("tim_tukang").select("id, nama, aktif, urutan, jenis").order("urutan"),
    supabase
      .from("pekerjaan")
      .select(
        "id, nama, tipe, jadwal_siap_at, created_at, estimasi_hari_perakitan, estimasi_hari_pemasangan, estimasi_hari_finishing, tim_las_id, tim_finishing_id, mulai_las_tetap, mulai_finishing_tetap",
      )
      .in("tipe", ["jasa", "jasa_bahan"]),
    supabase.from("gambar_kerja").select("pekerjaan_id, status, selesai_pada"),
    supabase.from("finishing").select("pekerjaan_id, status"),
  ]);

  if (timRes.error) return { error: timRes.error.message };
  if (pkRes.error) return { error: pkRes.error.message };
  if (gkRes.error) return { error: gkRes.error.message };
  if (finRes.error) return { error: finRes.error.message };

  const gkMap = new Map(
    (gkRes.data ?? []).map((g) => [g.pekerjaan_id, g]),
  );
  const finMap = new Map(
    (finRes.data ?? []).map((f) => [f.pekerjaan_id, f]),
  );

  const teams: TimTukang[] = (timRes.data ?? []).map((t) => ({
    id: t.id,
    nama: t.nama,
    aktif: t.aktif,
    urutan: t.urutan,
    jenis: (t.jenis ?? "las") as JenisTimTukang,
  }));

  const jobs: JadwalJobInput[] = [];
  for (const pk of pkRes.data ?? []) {
    const tipe = pk.tipe as TipeJadwalPekerjaan;
    const gk = gkMap.get(pk.id);
    const fin = finMap.get(pk.id);
    const gambarStatus = (gk?.status ?? null) as StatusTahap | null;
    const finishingStatus = (fin?.status ?? null) as StatusTahap | null;

    if (!jobSiapJadwal({ tipe, gambarStatus })) {
      continue;
    }

    const siapAt =
      pk.jadwal_siap_at ||
      (tipe === "jasa_bahan" ? gk?.selesai_pada : null) ||
      pk.created_at;

    jobs.push({
      pekerjaanId: pk.id,
      nama: pk.nama,
      tipe,
      siapAt,
      estimasiHariPerakitan: pk.estimasi_hari_perakitan ?? 3,
      estimasiHariPemasangan:
        tipe === "jasa" ? 0 : (pk.estimasi_hari_pemasangan ?? 2),
      estimasiHariFinishing:
        tipe === "jasa" ? 0 : (pk.estimasi_hari_finishing ?? 1),
      timLasId: tipe === "jasa" ? null : pk.tim_las_id,
      timFinishingId: pk.tim_finishing_id,
      mulaiLasTetap: tipe === "jasa" ? null : pk.mulai_las_tetap,
      mulaiFinishingTetap: pk.mulai_finishing_tetap,
      finishingStatus,
      gambarStatus,
    });
  }

  const assignments = scheduleJobs(teams, jobs, todayLocalISO());
  const assignedIds = new Set(assignments.map((a) => a.pekerjaanId));

  for (const pk of pkRes.data ?? []) {
    if (assignedIds.has(pk.id)) continue;
    const tipe = pk.tipe as TipeJadwalPekerjaan;
    const gk = gkMap.get(pk.id);
    // Keluar antrian (gambar belum lengkap) → bersihkan tim + tanggal
    if (tipe === "jasa") continue;
    if (gk?.status === "lengkap") continue;
    await supabase.from("pekerjaan").update(clearJadwalFields()).eq("id", pk.id);
  }

  for (const a of assignments) {
    const hasTanggal = Boolean(a.mulaiLas || a.mulaiFinishing);
    const { error } = await supabase
      .from("pekerjaan")
      .update({
        tim_tukang_id: a.timLasId,
        tim_las_id: a.timLasId,
        tim_finishing_id: a.timFinishingId,
        mulai_rencana: hasTanggal ? a.mulaiRencana : null,
        selesai_rencana: hasTanggal ? a.selesaiRencana : null,
        mulai_las: a.mulaiLas,
        selesai_las: a.selesaiLas,
        mulai_finishing: a.mulaiFinishing,
        selesai_finishing: a.selesaiFinishing,
      })
      .eq("id", a.pekerjaanId);
    if (error) return { error: error.message };
  }

  return { error: null };
}

/** Tandai job siap jadwal (gambar selesai / jasa baru) lalu hitung ulang. */
export async function markJadwalSiapAndReschedule(
  supabase: Client,
  pekerjaanId: string,
): Promise<{ error: string | null }> {
  const { error: upErr } = await supabase
    .from("pekerjaan")
    .update({ jadwal_siap_at: new Date().toISOString() })
    .eq("id", pekerjaanId)
    .is("jadwal_siap_at", null);
  if (upErr) return { error: upErr.message };
  return rescheduleAllJadwal(supabase);
}

/** Simpan pilihan tim manual, lalu hitung ulang tanggal. */
export async function setTimPekerjaanAndReschedule(
  supabase: Client,
  pekerjaanId: string,
  input: { timLasId: string | null; timFinishingId: string | null },
): Promise<{ error: string | null }> {
  const { error: upErr } = await supabase
    .from("pekerjaan")
    .update({
      tim_tukang_id: input.timLasId,
      tim_las_id: input.timLasId,
      tim_finishing_id: input.timFinishingId,
    })
    .eq("id", pekerjaanId);
  if (upErr) return { error: upErr.message };
  return rescheduleAllJadwal(supabase);
}

/** Soft pin tanggal mulai Las / Finishing, lalu hitung ulang. */
export async function setMulaiTetapAndReschedule(
  supabase: Client,
  pekerjaanId: string,
  input: {
    mulaiLasTetap: string | null;
    mulaiFinishingTetap: string | null;
  },
): Promise<{ error: string | null }> {
  const { error: upErr } = await supabase
    .from("pekerjaan")
    .update({
      mulai_las_tetap: input.mulaiLasTetap,
      mulai_finishing_tetap: input.mulaiFinishingTetap,
    })
    .eq("id", pekerjaanId);
  if (upErr) return { error: upErr.message };
  return rescheduleAllJadwal(supabase);
}

/**
 * Lambat (+hari) / Maju (−hari): ubah estimasi durasi, lalu hitung ulang
 * seluruh antrian FIFO per tim (job di belakang ikut bergeser).
 */
export async function geserEstimasiAndReschedule(
  supabase: Client,
  pekerjaanId: string,
  deltaHari: number,
): Promise<{ error: string | null }> {
  const delta = Math.trunc(deltaHari);
  if (!Number.isFinite(delta) || delta === 0) {
    return { error: "Isi jumlah hari (minimal 1)." };
  }

  const { data: pk, error: pkErr } = await supabase
    .from("pekerjaan")
    .select(
      "id, tipe, estimasi_hari_perakitan, estimasi_hari_pemasangan, estimasi_hari_finishing",
    )
    .eq("id", pekerjaanId)
    .maybeSingle();
  if (pkErr) return { error: pkErr.message };
  if (!pk) return { error: "Pekerjaan tidak ditemukan." };

  const isJasa = pk.tipe === "jasa";
  let a = Math.max(1, pk.estimasi_hari_perakitan ?? 3);
  let b = isJasa ? 0 : Math.max(1, pk.estimasi_hari_pemasangan ?? 2);
  let c = isJasa ? 0 : Math.max(1, pk.estimasi_hari_finishing ?? 1);

  if (delta > 0) {
    // Lambat: tambah hari ke fase utama (jasa = slot finishing; jasa+bahan = las/perakitan)
    a = Math.min(60, a + delta);
  } else {
    let sisa = -delta;
    const kurangi = (v: number) => {
      const bisa = Math.max(0, v - 1);
      const ambil = Math.min(bisa, sisa);
      sisa -= ambil;
      return v - ambil;
    };
    if (isJasa) {
      a = kurangi(a);
    } else {
      a = kurangi(a);
      b = kurangi(b);
      c = kurangi(c);
    }
    if (sisa > 0) {
      return {
        error: `Tidak bisa maju ${-delta} hari — estimasi sudah di batas minimum.`,
      };
    }
  }

  const { error: upErr } = await supabase
    .from("pekerjaan")
    .update({
      estimasi_hari_perakitan: a,
      estimasi_hari_pemasangan: isJasa ? 0 : b,
      estimasi_hari_finishing: isJasa ? 0 : c,
    })
    .eq("id", pekerjaanId);
  if (upErr) return { error: upErr.message };
  return rescheduleAllJadwal(supabase);
}
