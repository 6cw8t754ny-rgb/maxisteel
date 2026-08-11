import { todayLocalISO } from "@/lib/format";
import type { StatusTahap } from "@/lib/workflow";

export const DEFAULT_HARI_PERAKITAN = 3;
export const DEFAULT_HARI_PEMASANGAN = 2;
export const DEFAULT_HARI_FINISHING = 1;

export type JenisTimTukang = "las" | "finishing";

export type TimTukang = {
  id: string;
  nama: string;
  aktif: boolean;
  urutan: number;
  jenis: JenisTimTukang;
};

export type TipeJadwalPekerjaan = "jasa" | "jasa_bahan";

export type JadwalJobInput = {
  pekerjaanId: string;
  nama: string;
  tipe: TipeJadwalPekerjaan;
  /** ISO timestamp atau date — urutan antrian */
  siapAt: string;
  estimasiHariPerakitan: number;
  estimasiHariPemasangan: number;
  estimasiHariFinishing: number;
  /** Tim dipilih manual user (bukan auto FIFO). */
  timLasId: string | null;
  timFinishingId: string | null;
  /** Soft pin: fase Las tidak mulai sebelum tanggal ini (YYYY-MM-DD). */
  mulaiLasTetap: string | null;
  /** Soft pin: fase Finishing/Jasa tidak mulai sebelum tanggal ini. */
  mulaiFinishingTetap: string | null;
  /** finishing lengkap → tidak masuk jadwal lagi */
  finishingStatus: StatusTahap | null;
  gambarStatus: StatusTahap | null;
};

export type JadwalAssignment = {
  pekerjaanId: string;
  timLasId: string | null;
  timFinishingId: string | null;
  mulaiLas: string | null;
  selesaiLas: string | null;
  mulaiFinishing: string | null;
  selesaiFinishing: string | null;
  /** Overall: mulai las → selesai finishing */
  mulaiRencana: string;
  selesaiRencana: string;
  hariPerakitan: number;
  hariPemasangan: number;
  hariFinishing: number;
  totalHari: number;
};

function clampHari(n: number, fallback: number) {
  const v = Math.trunc(Number(n));
  if (!Number.isFinite(v) || v < 1) return fallback;
  return Math.min(60, v);
}

export function totalHariEstimasi(
  job: Pick<
    JadwalJobInput,
    | "tipe"
    | "estimasiHariPerakitan"
    | "estimasiHariPemasangan"
    | "estimasiHariFinishing"
  >,
) {
  /** Jasa: satu fase pengerjaan di slot Team Finishing. */
  if (job.tipe === "jasa") {
    const a = clampHari(job.estimasiHariPerakitan, DEFAULT_HARI_PERAKITAN);
    return {
      perakitan: 0,
      pemasangan: 0,
      finishing: a,
      hariLas: 0,
      total: a,
    };
  }
  const a = clampHari(job.estimasiHariPerakitan, DEFAULT_HARI_PERAKITAN);
  const b = clampHari(job.estimasiHariPemasangan, DEFAULT_HARI_PEMASANGAN);
  const c = clampHari(job.estimasiHariFinishing, DEFAULT_HARI_FINISHING);
  return {
    perakitan: a,
    pemasangan: b,
    finishing: c,
    hariLas: a + b,
    total: a + b + c,
  };
}

/** Parse YYYY-MM-DD sebagai tanggal lokal (hindari UTC shift). */
export function parseLocalDate(isoDate: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!m) return new Date(NaN);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Tambah (hari - 1) karena mulai inklusif: 1 hari = hari yang sama. */
export function addDaysInclusive(startISO: string, totalHari: number): string {
  const d = parseLocalDate(startISO);
  d.setDate(d.getDate() + Math.max(1, totalHari) - 1);
  return formatLocalDate(d);
}

export function nextDay(iso: string): string {
  const d = parseLocalDate(iso);
  d.setDate(d.getDate() + 1);
  return formatLocalDate(d);
}

export function maxDate(a: string, b: string): string {
  return a >= b ? a : b;
}

export function monthKeyFromDate(iso: string): string {
  return iso.slice(0, 7); // YYYY-MM
}

export function daysInMonth(year: number, monthIndex0: number): number {
  return new Date(year, monthIndex0 + 1, 0).getDate();
}

export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function labelBulanId(ym: string): string {
  const BULAN = [
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
  ];
  const [y, m] = ym.split("-").map(Number);
  return `${BULAN[m - 1] ?? m} ${y}`;
}

function sortTeams(teams: TimTukang[]) {
  return [...teams].sort(
    (a, b) => a.urutan - b.urutan || a.nama.localeCompare(b.nama, "id"),
  );
}

/**
 * FIFO dua fase — tim dipilih manual:
 * - Team Las: perakitan + pemasangan (jasa_bahan)
 * - Team Finishing: finishing (jasa_bahan setelah las) ATAU pengerjaan (jasa)
 *
 * Engine hanya menghitung tanggal mulai/selesai dari tim yang sudah dipilih.
 * Job tanpa tim → masuk antrian, belum punya batang di Gantt.
 *
 * Antrian masuk:
 * - jasa_bahan → Gambar Kerja lengkap
 * - jasa → langsung
 */
export function jobSiapJadwal(job: Pick<JadwalJobInput, "tipe" | "gambarStatus">) {
  if (job.tipe === "jasa") return true;
  return job.gambarStatus === "lengkap";
}

export function scheduleJobs(
  teams: TimTukang[],
  jobs: JadwalJobInput[],
  todayISO = todayLocalISO(),
): JadwalAssignment[] {
  const lasTeams = sortTeams(
    teams.filter((t) => t.aktif && t.jenis === "las"),
  );
  const finTeams = sortTeams(
    teams.filter((t) => t.aktif && t.jenis === "finishing"),
  );
  const lasIds = new Set(lasTeams.map((t) => t.id));
  const finIds = new Set(finTeams.map((t) => t.id));

  const queue = jobs
    .filter((j) => jobSiapJadwal(j))
    .sort((a, b) => {
      const sa = a.siapAt || "";
      const sb = b.siapAt || "";
      if (sa !== sb) return sa.localeCompare(sb);
      return a.pekerjaanId.localeCompare(b.pekerjaanId);
    });

  const freeLas = new Map<string, string>();
  for (const t of lasTeams) freeLas.set(t.id, todayISO);
  const freeFin = new Map<string, string>();
  for (const t of finTeams) freeFin.set(t.id, todayISO);

  const out: JadwalAssignment[] = [];
  for (const job of queue) {
    const days = totalHariEstimasi(job);
    const isJasa = job.tipe === "jasa";

    /** Jasa hanya Team Finishing; jasa_bahan pakai Las + Finishing. */
    const timLasId =
      !isJasa && job.timLasId && lasIds.has(job.timLasId)
        ? job.timLasId
        : null;
    const timFinishingId =
      job.timFinishingId && finIds.has(job.timFinishingId)
        ? job.timFinishingId
        : null;

    let mulaiLas: string | null = null;
    let selesaiLas: string | null = null;
    let siapFinishing = todayISO;

    if (timLasId && days.hariLas > 0) {
      const pin = job.mulaiLasTetap || todayISO;
      const start = maxDate(
        maxDate(freeLas.get(timLasId) ?? todayISO, todayISO),
        pin,
      );
      mulaiLas = start;
      selesaiLas = addDaysInclusive(start, days.hariLas);
      freeLas.set(timLasId, nextDay(selesaiLas));
      siapFinishing = nextDay(selesaiLas);
    }

    let mulaiFinishing: string | null = null;
    let selesaiFinishing: string | null = null;

    // Finishing: jasa langsung; jasa_bahan setelah Las (atau tanpa fase Las)
    if (
      timFinishingId &&
      days.finishing > 0 &&
      (isJasa || mulaiLas != null || days.hariLas === 0)
    ) {
      const pin = job.mulaiFinishingTetap || siapFinishing;
      const start = maxDate(
        maxDate(freeFin.get(timFinishingId) ?? siapFinishing, siapFinishing),
        pin,
      );
      mulaiFinishing = start;
      selesaiFinishing = addDaysInclusive(start, days.finishing);
      freeFin.set(timFinishingId, nextDay(selesaiFinishing));
    }

    const mulaiRencana = mulaiLas ?? mulaiFinishing;
    const selesaiRencana =
      selesaiFinishing ?? selesaiLas ?? mulaiRencana;

    out.push({
      pekerjaanId: job.pekerjaanId,
      timLasId,
      timFinishingId,
      mulaiLas,
      selesaiLas,
      mulaiFinishing,
      selesaiFinishing,
      mulaiRencana: mulaiRencana ?? todayISO,
      selesaiRencana: selesaiRencana ?? todayISO,
      hariPerakitan: days.perakitan,
      hariPemasangan: days.pemasangan,
      hariFinishing: days.finishing,
      totalHari: days.total,
    });
  }
  return out;
}

/** Posisi batang dalam bulan (0–1 fraction), null jika di luar bulan. */
export function barInMonth(
  mulaiISO: string,
  selesaiISO: string,
  ym: string,
): { leftPct: number; widthPct: number } | null {
  const [y, m] = ym.split("-").map(Number);
  const monthStart = new Date(y, m - 1, 1);
  const monthEnd = new Date(y, m - 1, daysInMonth(y, m - 1));
  const start = parseLocalDate(mulaiISO);
  const end = parseLocalDate(selesaiISO);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  if (end < monthStart || start > monthEnd) return null;

  const clipStart = start < monthStart ? monthStart : start;
  const clipEnd = end > monthEnd ? monthEnd : end;
  const dim = daysInMonth(y, m - 1);
  const leftDay = clipStart.getDate(); // 1-based
  const rightDay = clipEnd.getDate();
  const leftPct = ((leftDay - 1) / dim) * 100;
  const widthPct = ((rightDay - leftDay + 1) / dim) * 100;
  return { leftPct, widthPct: Math.max(widthPct, 100 / dim) };
}

const HARI_PENDEK = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"] as const;
const BULAN_PENDEK = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

/** Senin minggu yang berisi `iso` (Minggu → Senin sebelumnya). */
export function startOfWeekMonday(iso: string): string {
  const d = parseLocalDate(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const day = d.getDay(); // 0=Min … 6=Sab
  const delta = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + delta);
  return formatLocalDate(d);
}

/** 2 minggu kalender dari Senin: Sen–Sab × 2 (tanpa Minggu). */
export function biweekWorkdays(mondayISO: string): string[] {
  const monday = startOfWeekMonday(mondayISO);
  const out: string[] = [];
  const d = parseLocalDate(monday);
  for (let i = 0; i < 14; i++) {
    if (d.getDay() !== 0) out.push(formatLocalDate(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

export function shiftBiweek(mondayISO: string, deltaPeriods: number): string {
  const d = parseLocalDate(startOfWeekMonday(mondayISO));
  d.setDate(d.getDate() + deltaPeriods * 14);
  return formatLocalDate(d);
}

export function labelBiweekId(mondayISO: string): string {
  const days = biweekWorkdays(mondayISO);
  if (days.length === 0) return mondayISO;
  const a = parseLocalDate(days[0]!);
  const b = parseLocalDate(days[days.length - 1]!);
  const fmt = (d: Date) =>
    `${d.getDate()} ${BULAN_PENDEK[d.getMonth()] ?? ""} ${d.getFullYear()}`;
  return `${fmt(a)} – ${fmt(b)}`;
}

export function labelHariKolom(iso: string): string {
  const d = parseLocalDate(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${HARI_PENDEK[d.getDay()] ?? ""} ${d.getDate()}`;
}

/** Posisi batang di kolom hari kerja; null jika tidak overlap. */
export function barInWorkdays(
  mulaiISO: string,
  selesaiISO: string,
  days: string[],
): { leftPct: number; widthPct: number } | null {
  if (days.length === 0) return null;
  let first = -1;
  let last = -1;
  for (let i = 0; i < days.length; i++) {
    const day = days[i]!;
    if (day >= mulaiISO && day <= selesaiISO) {
      if (first < 0) first = i;
      last = i;
    }
  }
  if (first < 0) return null;
  const n = days.length;
  const leftPct = (first / n) * 100;
  const widthPct = ((last - first + 1) / n) * 100;
  return { leftPct, widthPct: Math.max(widthPct, 100 / n) };
}
