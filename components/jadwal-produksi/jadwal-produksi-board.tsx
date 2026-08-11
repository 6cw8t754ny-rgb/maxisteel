"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import { formatDate, todayLocalISO } from "@/lib/format";
import {
  barInWorkdays,
  biweekWorkdays,
  labelBiweekId,
  labelHariKolom,
  nextDay,
  shiftBiweek,
  startOfWeekMonday,
  type JenisTimTukang,
  type TipeJadwalPekerjaan,
} from "@/lib/jadwal-produksi";
import { rescheduleAllJadwal, setTimPekerjaanAndReschedule, setMulaiTetapAndReschedule, geserEstimasiAndReschedule } from "@/lib/jadwal-reschedule";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export type JadwalTimRow = {
  id: string;
  nama: string;
  aktif: boolean;
  urutan: number;
  jenis: JenisTimTukang;
};

export type JadwalJobRow = {
  pekerjaanId: string;
  nama: string;
  tipe: TipeJadwalPekerjaan;
  alamat: string;
  timLasId: string | null;
  timFinishingId: string | null;
  mulaiLas: string | null;
  selesaiLas: string | null;
  mulaiFinishing: string | null;
  selesaiFinishing: string | null;
  mulaiRencana: string | null;
  selesaiRencana: string | null;
  mulaiLasTetap: string | null;
  mulaiFinishingTetap: string | null;
  jadwalSiapAt: string | null;
  estimasiHariPerakitan: number;
  estimasiHariPemasangan: number;
  estimasiHariFinishing: number;
  finishingStatus: string | null;
};

type Props = {
  initialTeams: JadwalTimRow[];
  initialJobs: JadwalJobRow[];
  /** Senin awal periode 2 minggu (YYYY-MM-DD). */
  initialPeriodStart: string;
};

const BAR_LAS = "bg-sky-700";
const BAR_FIN = "bg-amber-700";

export function JadwalProduksiBoard({
  initialTeams,
  initialJobs,
  initialPeriodStart,
}: Props) {
  const router = useRouter();
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const { runProtected } = useEditAuth();
  const [teams, setTeams] = useState(initialTeams);
  const [jobs, setJobs] = useState(initialJobs);
  const [periodStart, setPeriodStart] = useState(() =>
    startOfWeekMonday(initialPeriodStart),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newTeamName, setNewTeamName] = useState("");
  const [newTeamJenis, setNewTeamJenis] = useState<JenisTimTukang>("las");
  const [editingEstimasi, setEditingEstimasi] = useState<string | null>(null);
  const [geserHari, setGeserHari] = useState<Record<string, number>>({});

  const today = todayLocalISO();
  const dayCols = biweekWorkdays(periodStart);
  const dim = dayCols.length;

  const lasTeams = teams
    .filter((t) => t.aktif && t.jenis === "las")
    .sort((a, b) => a.urutan - b.urutan || a.nama.localeCompare(b.nama, "id"));
  const finTeams = teams
    .filter((t) => t.aktif && t.jenis === "finishing")
    .sort((a, b) => a.urutan - b.urutan || a.nama.localeCompare(b.nama, "id"));

  const jobsInPeriod = jobs.filter((j) => {
    const lasOk =
      j.mulaiLas &&
      j.selesaiLas &&
      barInWorkdays(j.mulaiLas, j.selesaiLas, dayCols);
    const finOk =
      j.mulaiFinishing &&
      j.selesaiFinishing &&
      barInWorkdays(j.mulaiFinishing, j.selesaiFinishing, dayCols);
    return Boolean(lasOk || finOk);
  });

  const lasAktifSekarang = jobs.filter(
    (j) =>
      j.mulaiLas &&
      j.selesaiLas &&
      j.mulaiLas <= today &&
      j.selesaiLas >= today,
  ).length;
  const finAktifSekarang = jobs.filter(
    (j) =>
      j.mulaiFinishing &&
      j.selesaiFinishing &&
      j.mulaiFinishing <= today &&
      j.selesaiFinishing >= today,
  ).length;

  const antriLas = jobs.filter(
    (j) => j.mulaiLas && j.mulaiLas > today,
  ).length;
  const antriFin = jobs.filter(
    (j) => j.mulaiFinishing && j.mulaiFinishing > today,
  ).length;
  const belumPilihTim = jobs.filter((j) => {
    if (j.tipe === "jasa") return !j.timFinishingId;
    return !j.timLasId || !j.timFinishingId;
  }).length;

  function mapJobsFromPk(
    pkRows: {
      id: string;
      nama: string;
      tipe: string;
      lokasi_id: string;
      tim_las_id: string | null;
      tim_finishing_id: string | null;
      mulai_las: string | null;
      selesai_las: string | null;
      mulai_finishing: string | null;
      selesai_finishing: string | null;
      mulai_rencana: string | null;
      selesai_rencana: string | null;
      mulai_las_tetap: string | null;
      mulai_finishing_tetap: string | null;
      jadwal_siap_at: string | null;
      estimasi_hari_perakitan: number | null;
      estimasi_hari_pemasangan: number | null;
      estimasi_hari_finishing: number | null;
    }[],
    gkMap: Map<string, { status: string | null }>,
    finMap: Map<string, { status: string | null }>,
    lokMap: Record<string, string>,
  ): JadwalJobRow[] {
    const nextJobs: JadwalJobRow[] = [];
    for (const pk of pkRows) {
      const tipe = (pk.tipe === "jasa" ? "jasa" : "jasa_bahan") as TipeJadwalPekerjaan;
      const gk = gkMap.get(pk.id);
      const fin = finMap.get(pk.id);
      if (tipe === "jasa_bahan" && gk?.status !== "lengkap") continue;
      nextJobs.push({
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
    nextJobs.sort((a, b) =>
      (a.mulaiRencana || "").localeCompare(b.mulaiRencana || ""),
    );
    return nextJobs;
  }

  async function refreshFromDb() {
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
    if (timRes.error || pkRes.error || gkRes.error || finRes.error) {
      setError(
        timRes.error?.message ||
          pkRes.error?.message ||
          gkRes.error?.message ||
          finRes.error?.message ||
          "Gagal memuat ulang",
      );
      return;
    }
    const gkMap = new Map((gkRes.data ?? []).map((g) => [g.pekerjaan_id, g]));
    const finMap = new Map((finRes.data ?? []).map((f) => [f.pekerjaan_id, f]));
    const lokMap = Object.fromEntries(
      (lokRes.data ?? []).map((l) => [l.id, l.alamat]),
    );

    setTeams(
      (timRes.data ?? []).map((t) => ({
        id: t.id,
        nama: t.nama,
        aktif: t.aktif,
        urutan: t.urutan,
        jenis: (t.jenis ?? "las") as JenisTimTukang,
      })),
    );
    setJobs(mapJobsFromPk(pkRes.data ?? [], gkMap, finMap, lokMap));
  }

  async function hitungUlang() {
    setBusy(true);
    setError(null);
    const { error: err } = await rescheduleAllJadwal(supabase);
    if (err) {
      setError(err);
      setBusy(false);
      return;
    }
    await refreshFromDb();
    setBusy(false);
    router.refresh();
  }

  async function addTeam() {
    const nama = newTeamName.trim();
    if (!nama) return;
    setBusy(true);
    setError(null);
    const sameJenis = teams.filter((t) => t.jenis === newTeamJenis);
    const maxUrutan = sameJenis.reduce((m, t) => Math.max(m, t.urutan), 0);
    const { error: err } = await supabase.from("tim_tukang").insert({
      nama,
      aktif: true,
      urutan: maxUrutan + 1,
      jenis: newTeamJenis,
    });
    if (err) {
      setError(err.message);
      setBusy(false);
      return;
    }
    setNewTeamName("");
    await rescheduleAllJadwal(supabase);
    await refreshFromDb();
    setBusy(false);
    router.refresh();
  }

  async function toggleTimAktif(tim: JadwalTimRow) {
    setBusy(true);
    setError(null);
    const { error: err } = await supabase
      .from("tim_tukang")
      .update({ aktif: !tim.aktif })
      .eq("id", tim.id);
    if (err) {
      setError(err.message);
      setBusy(false);
      return;
    }
    await rescheduleAllJadwal(supabase);
    await refreshFromDb();
    setBusy(false);
    router.refresh();
  }

  async function renameTim(tim: JadwalTimRow, nama: string) {
    const next = nama.trim();
    if (!next || next === tim.nama) return;
    setBusy(true);
    setError(null);
    const { error: err } = await supabase
      .from("tim_tukang")
      .update({ nama: next })
      .eq("id", tim.id);
    if (err) {
      setError(err.message);
      setBusy(false);
      return;
    }
    await refreshFromDb();
    setBusy(false);
  }

  async function saveEstimasi(
    job: JadwalJobRow,
    perakitan: number,
    pemasangan: number,
    finishing: number,
  ) {
    setBusy(true);
    setError(null);
    const payload =
      job.tipe === "jasa"
        ? {
            estimasi_hari_perakitan: Math.max(1, Math.min(60, perakitan)),
            estimasi_hari_pemasangan: 0,
            estimasi_hari_finishing: 0,
          }
        : {
            estimasi_hari_perakitan: Math.max(1, Math.min(60, perakitan)),
            estimasi_hari_pemasangan: Math.max(1, Math.min(60, pemasangan)),
            estimasi_hari_finishing: Math.max(1, Math.min(60, finishing)),
          };
    const { error: err } = await supabase
      .from("pekerjaan")
      .update(payload)
      .eq("id", job.pekerjaanId);
    if (err) {
      setError(err.message);
      setBusy(false);
      return;
    }
    await rescheduleAllJadwal(supabase);
    await refreshFromDb();
    setEditingEstimasi(null);
    setBusy(false);
    router.refresh();
  }

  async function saveTim(
    job: JadwalJobRow,
    timLasId: string | null,
    timFinishingId: string | null,
  ) {
    setBusy(true);
    setError(null);
    const { error: err } = await setTimPekerjaanAndReschedule(supabase, job.pekerjaanId, {
      timLasId: job.tipe === "jasa" ? null : timLasId,
      timFinishingId,
    });
    if (err) {
      setError(err);
      setBusy(false);
      return;
    }
    await refreshFromDb();
    setBusy(false);
    router.refresh();
  }

  async function saveMulaiTetap(
    job: JadwalJobRow,
    mulaiLasTetap: string | null,
    mulaiFinishingTetap: string | null,
  ) {
    setBusy(true);
    setError(null);
    const { error: err } = await setMulaiTetapAndReschedule(
      supabase,
      job.pekerjaanId,
      {
        mulaiLasTetap: job.tipe === "jasa" ? null : mulaiLasTetap,
        mulaiFinishingTetap,
      },
    );
    if (err) {
      setError(err);
      setBusy(false);
      return;
    }
    await refreshFromDb();
    setBusy(false);
    router.refresh();
  }

  async function geserTimeline(job: JadwalJobRow, arah: "molor" | "majukan") {
    const n = Math.max(1, Math.min(30, Math.trunc(geserHari[job.pekerjaanId] ?? 1)));
    const delta = arah === "molor" ? n : -n;
    setBusy(true);
    setError(null);
    const { error: err } = await geserEstimasiAndReschedule(
      supabase,
      job.pekerjaanId,
      delta,
    );
    if (err) {
      setError(err);
      setBusy(false);
      return;
    }
    await refreshFromDb();
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-black print:hidden">
          {error}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 print:hidden">
        <Stat label="Team Las aktif" value={String(lasTeams.length)} />
        <Stat
          label="Las sekarang"
          value={`${lasAktifSekarang} / ${lasTeams.length || "—"}`}
        />
        <Stat label="Team Finishing aktif" value={String(finTeams.length)} />
        <Stat
          label="Finishing sekarang"
          value={`${finAktifSekarang} / ${finTeams.length || "—"}`}
        />
        <Stat label="Antri Las / Fin" value={`${antriLas} / ${antriFin}`} />
        <Stat
          label="Belum pilih tim"
          value={belumPilihTim ? String(belumPilihTim) : "—"}
        />
      </div>

      <section className="rounded-2xl border bg-white p-6 shadow-sm print:hidden">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-black">Tim tukang</h2>
            <p className="mt-1 text-sm text-slate-600">
              Team Las = perakitan + pemasangan (jasa + bahan). Team Finishing =
              finishing (jasa + bahan) atau pengerjaan (jasa). Tim dipilih manual
              per item di bawah.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => runProtected(() => void hitungUlang())}
            className="rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-medium text-black hover:bg-slate-100 disabled:opacity-50"
          >
            Hitung ulang jadwal
          </button>
        </div>

        <ul className="mt-4 space-y-2">
          {teams
            .slice()
            .sort(
              (a, b) =>
                a.jenis.localeCompare(b.jenis) ||
                a.urutan - b.urutan ||
                a.nama.localeCompare(b.nama, "id"),
            )
            .map((tim) => (
              <li
                key={tim.id}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 px-3 py-2"
              >
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                    tim.jenis === "las"
                      ? "bg-sky-100 text-sky-900"
                      : "bg-amber-100 text-amber-900"
                  }`}
                >
                  {tim.jenis === "las" ? "Las" : "Finishing"}
                </span>
                <input
                  className="min-w-[8rem] flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                  defaultValue={tim.nama}
                  disabled={busy}
                  onBlur={(e) =>
                    runProtected(() => void renameTim(tim, e.target.value))
                  }
                />
                <span
                  className={`text-xs font-medium ${
                    tim.aktif ? "text-emerald-700" : "text-slate-500"
                  }`}
                >
                  {tim.aktif ? "Aktif" : "Nonaktif"}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runProtected(() => void toggleTimAktif(tim))}
                  className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium hover:bg-slate-50"
                >
                  {tim.aktif ? "Nonaktifkan" : "Aktifkan"}
                </button>
              </li>
            ))}
        </ul>

        <div className="mt-4 flex flex-wrap gap-2">
          <select
            value={newTeamJenis}
            onChange={(e) =>
              setNewTeamJenis(e.target.value as JenisTimTukang)
            }
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          >
            <option value="las">Team Las</option>
            <option value="finishing">Team Finishing</option>
          </select>
          <input
            value={newTeamName}
            onChange={(e) => setNewTeamName(e.target.value)}
            placeholder="Nama tim baru"
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          />
          <button
            type="button"
            disabled={busy || !newTeamName.trim()}
            onClick={() => runProtected(() => void addTeam())}
            className="rounded-full bg-black px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Tambah tim
          </button>
        </div>
      </section>

      <section className="rounded-2xl border bg-white p-6 shadow-sm print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <div className="mb-3 hidden print:block">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-slate-500">
            MaxiSteel · Timeline Jadwal
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-black">
              {labelBiweekId(periodStart)}
            </h2>
            <p className="text-xs text-slate-500">
              2 minggu · Sen–Sab (tanpa Minggu)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={() => setPeriodStart(shiftBiweek(periodStart, -1))}
              className="rounded-full border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50"
            >
              ← 2 minggu lalu
            </button>
            <button
              type="button"
              onClick={() => setPeriodStart(startOfWeekMonday(today))}
              className="rounded-full border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50"
            >
              Periode ini
            </button>
            <button
              type="button"
              onClick={() => setPeriodStart(shiftBiweek(periodStart, 1))}
              className="rounded-full border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50"
            >
              2 minggu depan →
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded-full bg-black px-3 py-1.5 text-sm font-medium text-white"
            >
              Cetak timeline
            </button>
          </div>
        </div>

        {jobsInPeriod.length === 0 ? (
          <p className="mt-4 text-sm text-slate-600">
            Tidak ada jadwal di periode ini.
            {jobs.length > 0
              ? belumPilihTim > 0
                ? " Pilih tim di daftar antrian agar batang muncul di diagram."
                : " Geser ke periode lain, atau pastikan Team Las aktif."
              : " Tambah item Jasa dari Penawaran, atau selesaikan gambar di Gambar Drafter."}
          </p>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-4 rounded-sm bg-sky-700" />
            Las (jasa + bahan)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-4 rounded-sm bg-amber-700" />
            Finishing / Jasa
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <div className="min-w-[720px]">
            <div
              className="grid gap-px border-b border-slate-200 pb-1 text-[10px] text-slate-500"
              style={{
                gridTemplateColumns: `11rem repeat(${dim}, minmax(0, 1fr))`,
              }}
            >
              <div />
              {dayCols.map((d, idx) => (
                <div
                  key={d}
                  className={`text-center leading-tight ${
                    d === today ? "font-bold text-black" : ""
                  } ${idx === 6 ? "border-l border-slate-200 pl-0.5" : ""}`}
                >
                  {labelHariKolom(d)}
                </div>
              ))}
            </div>

            {jobsInPeriod.length === 0 ? null : (
              jobsInPeriod
                .slice()
                .sort((a, b) =>
                  (a.mulaiRencana || a.mulaiLas || "").localeCompare(
                    b.mulaiRencana || b.mulaiLas || "",
                  ),
                )
                .map((job) => {
                  const isJasa = job.tipe === "jasa";
                  const lasNama =
                    teams.find((t) => t.id === job.timLasId)?.nama ?? "—";
                  const finNama =
                    teams.find((t) => t.id === job.timFinishingId)?.nama ?? "—";
                  const lasBar =
                    !isJasa && job.mulaiLas && job.selesaiLas
                      ? barInWorkdays(job.mulaiLas, job.selesaiLas, dayCols)
                      : null;
                  const finBar =
                    job.mulaiFinishing && job.selesaiFinishing
                      ? barInWorkdays(
                          job.mulaiFinishing,
                          job.selesaiFinishing,
                          dayCols,
                        )
                      : null;
                  const lokasiLabel = job.alamat || "—";
                  return (
                    <div
                      key={job.pekerjaanId}
                      className="relative mt-2 grid items-center gap-px"
                      style={{
                        gridTemplateColumns: `11rem 1fr`,
                        minHeight: "2.75rem",
                      }}
                    >
                      <div className="pr-2">
                        <p
                          className="truncate text-sm font-medium text-black"
                          title={`${job.nama} (${lokasiLabel})`}
                        >
                          {job.nama}{" "}
                          <span className="font-normal text-slate-600">
                            ({lokasiLabel})
                          </span>
                        </p>
                        <p className="truncate text-[10px] text-slate-500">
                          {isJasa
                            ? `Jasa · ${finNama}`
                            : `${lasNama} → ${finNama}`}
                        </p>
                      </div>
                      <div className="relative h-9 rounded-md bg-slate-50">
                        <div
                          className="pointer-events-none absolute inset-0 grid"
                          style={{
                            gridTemplateColumns: `repeat(${dim}, minmax(0, 1fr))`,
                          }}
                        >
                          {dayCols.map((d, idx) => (
                            <div
                              key={d}
                              className={`border-r border-slate-200/70 last:border-r-0 ${
                                idx === 6 ? "border-l border-slate-300" : ""
                              }`}
                            />
                          ))}
                        </div>
                        {lasBar ? (
                          <div
                            title={`Las · ${job.nama} · ${lokasiLabel} · ${formatDate(job.mulaiLas!)} – ${formatDate(job.selesaiLas!)}`}
                            className={`absolute top-1 bottom-1 overflow-hidden px-1 text-[10px] font-medium leading-7 text-white ${BAR_LAS} ${
                              finBar ? "rounded-l" : "rounded"
                            }`}
                            style={{
                              left: `${lasBar.leftPct}%`,
                              width: `${lasBar.widthPct}%`,
                              borderTopRightRadius:
                                finBar &&
                                job.selesaiLas &&
                                job.mulaiFinishing &&
                                nextDay(job.selesaiLas) === job.mulaiFinishing
                                  ? 0
                                  : undefined,
                              borderBottomRightRadius:
                                finBar &&
                                job.selesaiLas &&
                                job.mulaiFinishing &&
                                nextDay(job.selesaiLas) === job.mulaiFinishing
                                  ? 0
                                  : undefined,
                            }}
                          >
                            <span className="block truncate">Las</span>
                          </div>
                        ) : null}
                        {finBar ? (
                          <div
                            title={`${isJasa ? "Jasa" : "Finishing"} · ${job.nama} · ${lokasiLabel} · ${formatDate(job.mulaiFinishing!)} – ${formatDate(job.selesaiFinishing!)}`}
                            className={`absolute top-1 bottom-1 overflow-hidden px-1 text-[10px] font-medium leading-7 text-white ${BAR_FIN} ${
                              isJasa || !lasBar ? "rounded" : "rounded-r"
                            }`}
                            style={{
                              left: `${finBar.leftPct}%`,
                              width: `${finBar.widthPct}%`,
                              borderTopLeftRadius:
                                !isJasa &&
                                lasBar &&
                                job.selesaiLas &&
                                job.mulaiFinishing &&
                                nextDay(job.selesaiLas) === job.mulaiFinishing
                                  ? 0
                                  : undefined,
                              borderBottomLeftRadius:
                                !isJasa &&
                                lasBar &&
                                job.selesaiLas &&
                                job.mulaiFinishing &&
                                nextDay(job.selesaiLas) === job.mulaiFinishing
                                  ? 0
                                  : undefined,
                            }}
                          >
                            <span className="block truncate">
                              {isJasa ? "Jasa" : "Fin"}
                            </span>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })
            )}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border bg-white p-6 shadow-sm print:hidden">
        <h2 className="text-lg font-semibold text-black">Antrian & jadwal</h2>
        <p className="mt-1 text-sm text-slate-600">
          Pilih sendiri Team Las / Finishing per item. Tanggal dihitung otomatis
          setelah tim dipilih (FIFO per tim).{" "}
          <strong>Jasa</strong> cukup Team Finishing.{" "}
          <strong>Jasa + Bahan</strong> butuh Las + Finishing.{" "}
          <strong>Mulai min.</strong> = tidak mulai sebelum tanggal itu; jika
          tim sibuk, digeser. <strong>Lambat / Maju</strong> mengubah estimasi
          hari lalu menggeser antrian di tim yang sama.
        </p>

        {jobs.length === 0 ? (
          <p className="mt-4 text-sm text-slate-600">
            Antrian kosong. Tambah item Jasa dari Penawaran, atau selesaikan
            gambar di{" "}
            <Link href="/gambar-drafter" className="underline">
              Gambar Drafter
            </Link>
            .
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {jobs.map((job) => {
              const lasNama =
                teams.find((t) => t.id === job.timLasId)?.nama ?? "—";
              const finNama =
                teams.find((t) => t.id === job.timFinishingId)?.nama ?? "—";
              const isJasa = job.tipe === "jasa";
              const total = isJasa
                ? job.estimasiHariPerakitan
                : job.estimasiHariPerakitan +
                  job.estimasiHariPemasangan +
                  job.estimasiHariFinishing;
              const perluTim = isJasa
                ? !job.timFinishingId
                : !job.timLasId || !job.timFinishingId;
              const isOver =
                job.selesaiRencana &&
                job.selesaiRencana < today &&
                (isJasa || job.finishingStatus !== "lengkap");
              return (
                <li key={job.pekerjaanId} className="py-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-black">
                        {job.nama}{" "}
                        <span className="text-xs font-normal text-slate-500">
                          · {isJasa ? "Jasa" : "Jasa + Bahan"}
                        </span>
                        {perluTim ? (
                          <span className="ml-2 text-xs font-medium text-amber-800">
                            Belum pilih tim
                          </span>
                        ) : null}
                      </p>
                      <p className="text-sm text-slate-600">{job.alamat}</p>

                      <div className="mt-2 flex flex-wrap gap-2">
                        {isJasa ? (
                          <label className="text-xs text-slate-600">
                            Team Finishing
                            <select
                              className="mt-1 block min-w-[10rem] rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-black"
                              disabled={busy || finTeams.length === 0}
                              value={job.timFinishingId ?? ""}
                              onChange={(e) => {
                                const v = e.target.value || null;
                                runProtected(() =>
                                  void saveTim(job, null, v),
                                );
                              }}
                            >
                              <option value="">— Pilih —</option>
                              {finTeams.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.nama}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : (
                          <>
                            <label className="text-xs text-slate-600">
                              Team Las
                              <select
                                className="mt-1 block min-w-[10rem] rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-black"
                                disabled={busy || lasTeams.length === 0}
                                value={job.timLasId ?? ""}
                                onChange={(e) => {
                                  const v = e.target.value || null;
                                  runProtected(() =>
                                    void saveTim(job, v, job.timFinishingId),
                                  );
                                }}
                              >
                                <option value="">— Pilih —</option>
                                {lasTeams.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.nama}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="text-xs text-slate-600">
                              Team Finishing
                              <select
                                className="mt-1 block min-w-[10rem] rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-black"
                                disabled={busy || finTeams.length === 0}
                                value={job.timFinishingId ?? ""}
                                onChange={(e) => {
                                  const v = e.target.value || null;
                                  runProtected(() =>
                                    void saveTim(job, job.timLasId, v),
                                  );
                                }}
                              >
                                <option value="">— Pilih —</option>
                                {finTeams.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.nama}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </>
                        )}
                      </div>

                      <div className="mt-2 flex flex-wrap items-end gap-2">
                        {!isJasa ? (
                          <label className="text-xs text-slate-600">
                            Mulai min. Las
                            <div className="mt-1 flex items-center gap-1">
                              <input
                                type="date"
                                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-black"
                                disabled={busy}
                                value={job.mulaiLasTetap ?? ""}
                                onChange={(e) => {
                                  const v = e.target.value || null;
                                  runProtected(() =>
                                    void saveMulaiTetap(
                                      job,
                                      v,
                                      job.mulaiFinishingTetap,
                                    ),
                                  );
                                }}
                              />
                              {job.mulaiLasTetap ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  title="Hapus pin Las"
                                  onClick={() =>
                                    runProtected(() =>
                                      void saveMulaiTetap(
                                        job,
                                        null,
                                        job.mulaiFinishingTetap,
                                      ),
                                    )
                                  }
                                  className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs hover:bg-slate-50"
                                >
                                  Hapus
                                </button>
                              ) : null}
                            </div>
                          </label>
                        ) : null}
                        <label className="text-xs text-slate-600">
                          Mulai min. {isJasa ? "Jasa" : "Finishing"}
                          <div className="mt-1 flex items-center gap-1">
                            <input
                              type="date"
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-black"
                              disabled={busy}
                              value={job.mulaiFinishingTetap ?? ""}
                              onChange={(e) => {
                                const v = e.target.value || null;
                                runProtected(() =>
                                  void saveMulaiTetap(
                                    job,
                                    job.mulaiLasTetap,
                                    v,
                                  ),
                                );
                              }}
                            />
                            {job.mulaiFinishingTetap ? (
                              <button
                                type="button"
                                disabled={busy}
                                title="Hapus pin"
                                onClick={() =>
                                  runProtected(() =>
                                    void saveMulaiTetap(
                                      job,
                                      job.mulaiLasTetap,
                                      null,
                                    ),
                                  )
                                }
                                className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs hover:bg-slate-50"
                              >
                                Hapus
                              </button>
                            ) : null}
                          </div>
                        </label>
                        {job.mulaiLasTetap || job.mulaiFinishingTetap ? (
                          <span className="mb-1 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-900">
                            Pin aktif
                          </span>
                        ) : null}
                      </div>

                      {isJasa ? (
                        <p className="mt-2 text-sm text-slate-700">
                          {job.mulaiFinishing
                            ? `${finNama} · ${formatDate(job.mulaiFinishing)} → ${formatDate(job.selesaiFinishing!)} · ${total} hari`
                            : `${total} hari estimasi`}
                          {isOver ? (
                            <span className="ml-2 text-rose-700">Overdue</span>
                          ) : null}
                        </p>
                      ) : (
                        <p className="mt-2 text-sm text-slate-700">
                          {job.mulaiLas
                            ? `Las ${lasNama}: ${formatDate(job.mulaiLas)} → ${formatDate(job.selesaiLas!)}`
                            : "Las belum dijadwalkan"}
                          {" · "}
                          {job.mulaiFinishing
                            ? `Fin ${finNama}: ${formatDate(job.mulaiFinishing)} → ${formatDate(job.selesaiFinishing!)}`
                            : "Finishing belum dijadwalkan"}
                          {" · "}
                          {total} hari
                          {isOver ? (
                            <span className="ml-2 text-rose-700">Overdue</span>
                          ) : null}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setEditingEstimasi(
                              editingEstimasi === job.pekerjaanId
                                ? null
                                : job.pekerjaanId,
                            )
                          }
                          className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium hover:bg-slate-50"
                        >
                          Estimasi
                        </button>
                      </div>
                      {!perluTim && (job.mulaiLas || job.mulaiFinishing) ? (
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <label className="flex items-center gap-1 text-xs text-slate-600">
                            <span className="sr-only">Jumlah hari geser</span>
                            <input
                              type="number"
                              min={1}
                              max={30}
                              value={geserHari[job.pekerjaanId] ?? 1}
                              disabled={busy}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                setGeserHari((prev) => ({
                                  ...prev,
                                  [job.pekerjaanId]: Number.isFinite(v)
                                    ? v
                                    : 1,
                                }));
                              }}
                              className="w-14 rounded-lg border border-slate-200 px-2 py-1 text-sm tabular-nums"
                            />
                            <span>hari</span>
                          </label>
                          <button
                            type="button"
                            disabled={busy}
                            title="Tambah hari estimasi — antrian di belakang mundur"
                            onClick={() =>
                              runProtected(() => void geserTimeline(job, "molor"))
                            }
                            className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-950 hover:bg-amber-100 disabled:opacity-50"
                          >
                            Lambat
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            title="Kurangi hari estimasi — antrian di belakang bisa maju"
                            onClick={() =>
                              runProtected(() =>
                                void geserTimeline(job, "majukan"),
                              )
                            }
                            className="rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-950 hover:bg-emerald-100 disabled:opacity-50"
                          >
                            Maju
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                  {editingEstimasi === job.pekerjaanId ? (
                    <EstimasiForm
                      job={job}
                      busy={busy}
                      onCancel={() => setEditingEstimasi(null)}
                      onSave={(a, b, c) =>
                        runProtected(() => void saveEstimasi(job, a, b, c))
                      }
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border bg-white px-4 py-3 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-1 text-xl font-semibold text-black">{value}</p>
    </div>
  );
}

function EstimasiForm({
  job,
  busy,
  onCancel,
  onSave,
}: {
  job: JadwalJobRow;
  busy: boolean;
  onCancel: () => void;
  onSave: (a: number, b: number, c: number) => void;
}) {
  const [a, setA] = useState(job.estimasiHariPerakitan);
  const [b, setB] = useState(job.estimasiHariPemasangan);
  const [c, setC] = useState(job.estimasiHariFinishing);
  if (job.tipe === "jasa") {
    return (
      <div className="mt-3 flex flex-wrap items-end gap-3 rounded-xl bg-slate-50 p-3">
        <label className="text-xs text-slate-600">
          Hari pengerjaan
          <input
            type="number"
            min={1}
            max={60}
            value={a}
            onChange={(e) => setA(Number(e.target.value))}
            className="mt-1 block w-20 rounded-lg border border-slate-200 px-2 py-1 text-sm"
          />
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => onSave(a, 0, 0)}
          className="rounded-full bg-black px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
        >
          Simpan
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-full border border-slate-200 px-3 py-1.5 text-xs font-medium"
        >
          Batal
        </button>
      </div>
    );
  }
  return (
    <div className="mt-3 flex flex-wrap items-end gap-3 rounded-xl bg-slate-50 p-3">
      <label className="text-xs text-slate-600">
        Perakitan
        <input
          type="number"
          min={1}
          max={60}
          value={a}
          onChange={(e) => setA(Number(e.target.value))}
          className="mt-1 block w-20 rounded-lg border border-slate-200 px-2 py-1 text-sm"
        />
      </label>
      <label className="text-xs text-slate-600">
        Pemasangan
        <input
          type="number"
          min={1}
          max={60}
          value={b}
          onChange={(e) => setB(Number(e.target.value))}
          className="mt-1 block w-20 rounded-lg border border-slate-200 px-2 py-1 text-sm"
        />
      </label>
      <label className="text-xs text-slate-600">
        Finishing
        <input
          type="number"
          min={1}
          max={60}
          value={c}
          onChange={(e) => setC(Number(e.target.value))}
          className="mt-1 block w-20 rounded-lg border border-slate-200 px-2 py-1 text-sm"
        />
      </label>
      <button
        type="button"
        disabled={busy}
        onClick={() => onSave(a, b, c)}
        className="rounded-full bg-black px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
      >
        Simpan
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="rounded-full border border-slate-200 px-3 py-1.5 text-xs font-medium"
      >
        Batal
      </button>
    </div>
  );
}
