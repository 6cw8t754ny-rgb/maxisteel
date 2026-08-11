import { AppShell } from "@/components/app-shell";
import {
  JadwalProduksiBoard,
  type JadwalJobRow,
  type JadwalTimRow,
} from "@/components/jadwal-produksi/jadwal-produksi-board";
import { todayLocalISO } from "@/lib/format";
import {
  startOfWeekMonday,
  type JenisTimTukang,
  type TipeJadwalPekerjaan,
} from "@/lib/jadwal-produksi";
import { rescheduleAllJadwal } from "@/lib/jadwal-reschedule";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Data live dari Supabase — jangan cache hasil build. */
export const dynamic = "force-dynamic";

export default async function JadwalProduksiPage() {
  const supabase = createSupabaseServerClient();

  await rescheduleAllJadwal(supabase);

  const [timRes, pkRes, gkRes, finRes, lokRes] = await Promise.all([
    supabase
      .from("tim_tukang")
      .select("id, nama, aktif, urutan, jenis")
      .order("urutan"),
    supabase
      .from("pekerjaan")
      .select(
        "id, nama, tipe, lokasi_id, tim_las_id, tim_finishing_id, mulai_las, selesai_las, mulai_finishing, selesai_finishing, mulai_rencana, selesai_rencana, mulai_las_tetap, mulai_finishing_tetap, jadwal_siap_at, estimasi_hari_perakitan, estimasi_hari_pemasangan, estimasi_hari_finishing",
      )
      .in("tipe", ["jasa", "jasa_bahan"]),
    supabase.from("gambar_kerja").select("pekerjaan_id, status"),
    supabase.from("finishing").select("pekerjaan_id, status"),
    supabase.from("lokasi").select("id, alamat"),
  ]);

  const error =
    timRes.error?.message ||
    pkRes.error?.message ||
    gkRes.error?.message ||
    finRes.error?.message ||
    lokRes.error?.message ||
    null;

  const teams: JadwalTimRow[] = (timRes.data ?? []).map((t) => ({
    id: t.id,
    nama: t.nama,
    aktif: t.aktif,
    urutan: t.urutan,
    jenis: (t.jenis ?? "las") as JenisTimTukang,
  }));

  const gkMap = new Map((gkRes.data ?? []).map((g) => [g.pekerjaan_id, g]));
  const finMap = new Map((finRes.data ?? []).map((f) => [f.pekerjaan_id, f]));
  const lokMap = Object.fromEntries(
    (lokRes.data ?? []).map((l) => [l.id, l.alamat]),
  );

  const jobs: JadwalJobRow[] = [];
  for (const pk of pkRes.data ?? []) {
    const tipe = pk.tipe as TipeJadwalPekerjaan;
    const gk = gkMap.get(pk.id);
    const fin = finMap.get(pk.id);
    if (tipe === "jasa_bahan" && gk?.status !== "lengkap") continue;
    jobs.push({
      pekerjaanId: pk.id,
      nama: pk.nama,
      tipe,
      alamat: lokMap[pk.lokasi_id] ?? "—",
      timLasId: pk.tim_las_id,
      timFinishingId: pk.tim_finishing_id,
      mulaiLas: pk.mulai_las,
      selesaiLas: pk.selesai_las,
      mulaiFinishing: pk.mulai_finishing,
      selesaiFinishing: pk.selesai_finishing,
      mulaiRencana: pk.mulai_rencana,
      selesaiRencana: pk.selesai_rencana,
      mulaiLasTetap: pk.mulai_las_tetap,
      mulaiFinishingTetap: pk.mulai_finishing_tetap,
      jadwalSiapAt: pk.jadwal_siap_at,
      estimasiHariPerakitan: pk.estimasi_hari_perakitan ?? 3,
      estimasiHariPemasangan:
        tipe === "jasa" ? 0 : (pk.estimasi_hari_pemasangan ?? 2),
      estimasiHariFinishing:
        tipe === "jasa" ? 0 : (pk.estimasi_hari_finishing ?? 1),
      finishingStatus: fin?.status ?? null,
    });
  }
  jobs.sort((a, b) =>
    (a.mulaiRencana || "").localeCompare(b.mulaiRencana || ""),
  );

  const periodStart = startOfWeekMonday(todayLocalISO());

  return (
    <AppShell
      title="Jadwal Produksi"
      description="Pilih tim per item. Opsional: Mulai min. Las/Finishing agar tidak mulai sebelum tanggal itu."
    >
      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-black">
          {error}
        </p>
      ) : (
        <JadwalProduksiBoard
          initialTeams={teams}
          initialJobs={jobs}
          initialPeriodStart={periodStart}
        />
      )}
    </AppShell>
  );
}
