import { todayLocalISO } from "@/lib/format";

/** Jatuh tempo = 7 hari setelah tanggal invoice terbit. */
export const HARI_JATUH_TEMPO_SETELAH_INVOICE = 7;

export function addDaysISO(isoDate: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!m) return isoDate;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${mo}-${day}`;
}

/** Tanggal jatuh tempo dari tanggal invoice (keluar). */
export function jatuhTempoDariInvoice(tanggalInvoice: string): string {
  return addDaysISO(tanggalInvoice, HARI_JATUH_TEMPO_SETELAH_INVOICE);
}

/** Uang pribadi terpakai = max(0, keluar − masuk). */
export function uangPribadiTerpakai(uangKeluar: number, uangMasuk: number): number {
  return Math.max(0, Number(uangKeluar || 0) - Number(uangMasuk || 0));
}

export function compareISODate(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** true jika hari ini sudah lewat tanggal jatuh tempo. */
export function isLewatJatuhTempo(
  jatuhTempo: string,
  today: string = todayLocalISO(),
): boolean {
  return compareISODate(today, jatuhTempo) > 0;
}

export function hariTerlambat(
  jatuhTempo: string,
  today: string = todayLocalISO(),
): number {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})/.exec(jatuhTempo.trim());
  const m2 = /^(\d{4})-(\d{2})-(\d{2})/.exec(today.trim());
  if (!m1 || !m2) return 0;
  const d1 = new Date(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const d2 = new Date(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  const diff = Math.floor((d2.getTime() - d1.getTime()) / 86_400_000);
  return Math.max(0, diff);
}
