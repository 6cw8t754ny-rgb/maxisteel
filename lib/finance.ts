import type { InvoicePenawaran } from "@/lib/database.types";
import { todayLocalISO } from "@/lib/format";

/** Jatuh tempo = 7 hari setelah tanggal invoice terbit. */
export const HARI_JATUH_TEMPO_SETELAH_INVOICE = 7;

const BULAN_ID = [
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

/** Ambil YYYY-MM dari tanggal ISO. */
export function bulanKeyDariTanggal(tanggalISO: string): string | null {
  const m = /^(\d{4})-(\d{2})/.exec(tanggalISO.trim());
  if (!m) return null;
  return `${m[1]}-${m[2]}`;
}

export function labelBulanId(bulanKey: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(bulanKey);
  if (!m) return bulanKey;
  const nama = BULAN_ID[Number(m[2]) - 1] ?? m[2];
  return `${nama} ${m[1]}`;
}

export type OmsetBulananRow = {
  bulanKey: string;
  label: string;
  jumlahPenawaran: number;
  /** Σ nilai_total penawaran di bulan itu (tanggal penawaran). */
  omset: number;
  modalAktual: number;
  /** Omset − modal aktual. */
  keuntungan: number;
};

/**
 * Kumpulkan penawaran per bulan kalender (berdasarkan tanggal penawaran).
 * Omset = nilai kontrak; keuntungan = omset − modal aktual.
 */
export function rekapOmsetPerBulan(
  rows: {
    tanggal: string;
    nilaiTotal: number;
    modalAktual: number;
  }[],
): OmsetBulananRow[] {
  const map = new Map<
    string,
    { jumlahPenawaran: number; omset: number; modalAktual: number }
  >();

  for (const row of rows) {
    const key = bulanKeyDariTanggal(row.tanggal);
    if (!key) continue;
    const prev = map.get(key) ?? {
      jumlahPenawaran: 0,
      omset: 0,
      modalAktual: 0,
    };
    map.set(key, {
      jumlahPenawaran: prev.jumlahPenawaran + 1,
      omset: prev.omset + Number(row.nilaiTotal || 0),
      modalAktual: prev.modalAktual + Number(row.modalAktual || 0),
    });
  }

  return Array.from(map.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([bulanKey, v]) => ({
      bulanKey,
      label: labelBulanId(bulanKey),
      jumlahPenawaran: v.jumlahPenawaran,
      omset: v.omset,
      modalAktual: v.modalAktual,
      keuntungan: v.omset - v.modalAktual,
    }));
}

export type OmsetTahunanRow = {
  tahun: string;
  jumlahPenawaran: number;
  /** Σ nilai_total penawaran bertanggal tahun itu. */
  omset: number;
  /** Σ pembayaran yang sudah masuk dari penawaran tahun itu. */
  terbayar: number;
  modalAktual: number;
  /** Omset − modal aktual. */
  keuntungan: number;
};

/** Omset per tahun kalender (berdasarkan tanggal penawaran), terbaru di atas. */
export function rekapOmsetPerTahun(
  rows: {
    tanggal: string;
    nilaiTotal: number;
    terbayar: number;
    modalAktual: number;
  }[],
): OmsetTahunanRow[] {
  const map = new Map<
    string,
    { jumlahPenawaran: number; omset: number; terbayar: number; modalAktual: number }
  >();
  for (const row of rows) {
    const m = /^(\d{4})-/.exec((row.tanggal || "").trim());
    if (!m) continue;
    const prev = map.get(m[1]) ?? {
      jumlahPenawaran: 0,
      omset: 0,
      terbayar: 0,
      modalAktual: 0,
    };
    map.set(m[1], {
      jumlahPenawaran: prev.jumlahPenawaran + 1,
      omset: prev.omset + Number(row.nilaiTotal || 0),
      terbayar: prev.terbayar + Number(row.terbayar || 0),
      modalAktual: prev.modalAktual + Number(row.modalAktual || 0),
    });
  }
  return Array.from(map.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([tahun, v]) => ({
      tahun,
      jumlahPenawaran: v.jumlahPenawaran,
      omset: v.omset,
      terbayar: v.terbayar,
      modalAktual: v.modalAktual,
      keuntungan: v.omset - v.modalAktual,
    }));
}

/** Rugi proyek = modal aktual melebihi nilai kontrak. */
export function rugiProyek(nilaiTotal: number, modalAktual: number): number {
  return Math.max(0, Number(modalAktual || 0) - Number(nilaiTotal || 0));
}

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

/** Invoice pelunasan “keluar” = jenis pelunasan + sudah PDF/cetak. */
export function invoicePelunasanSudahKeluar(
  inv:
    | (Pick<InvoicePenawaran, "pdf_dibuat_at" | "dicetak_at"> & {
        jenis?: InvoicePenawaran["jenis"] | null;
      })
    | null
    | undefined,
): boolean {
  if (!inv) return false;
  if (inv.jenis && inv.jenis !== "pelunasan") return false;
  return Boolean(inv.pdf_dibuat_at || inv.dicetak_at);
}

/** Ambil invoice pelunasan dari daftar (paling baru). */
export function pilihInvoicePelunasan(
  invoices: InvoicePenawaran[],
): InvoicePenawaran | null {
  const list = invoices
    .filter((i) => i.jenis === "pelunasan" && i.status === "terbit")
    .sort(
      (a, b) =>
        b.tanggal.localeCompare(a.tanggal) ||
        b.created_at.localeCompare(a.created_at),
    );
  return list[0] ?? null;
}

/** Tanggal jatuh tempo dari tanggal invoice (keluar). */
export function jatuhTempoDariInvoice(tanggalInvoice: string): string {
  return addDaysISO(tanggalInvoice, HARI_JATUH_TEMPO_SETELAH_INVOICE);
}

/** Uang pribadi terpakai (total gabungan) = max(0, keluar − masuk). Hanya ringkasan kasar. */
export function uangPribadiTerpakai(uangKeluar: number, uangMasuk: number): number {
  return Math.max(0, Number(uangKeluar || 0) - Number(uangMasuk || 0));
}

/**
 * Talangan satu proyek = modal yang sudah keluar yang BELUM tertutup uang masuk
 * proyek itu sendiri = max(0, modal aktual − terbayar).
 * Surplus proyek lain tidak boleh menutupi proyek yang menalangi.
 */
export function talanganProyek(modalAktual: number, terbayar: number): number {
  return Math.max(0, Number(modalAktual || 0) - Number(terbayar || 0));
}

/** Σ talangan per proyek = uang pribadi yang terpakai menalangi proyek. */
export function totalTalangan(
  rows: { modalAktual: number; terbayar: number }[],
): number {
  return rows.reduce((acc, r) => acc + talanganProyek(r.modalAktual, r.terbayar), 0);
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

export type PiutangKontraktorRow = {
  kontraktorId: string;
  kontraktorNama: string;
  /** Jumlah penawaran yang masih punya sisa tagihan. */
  jumlahPenawaran: number;
  piutang: number;
};

/** Σ sisa tagihan per kontraktor (hanya yang masih piutang > 0). */
export function rekapPiutangPerKontraktor(
  rows: {
    kontraktorId: string;
    kontraktorNama: string;
    sisa: number;
  }[],
): PiutangKontraktorRow[] {
  const map = new Map<
    string,
    { kontraktorNama: string; jumlahPenawaran: number; piutang: number }
  >();

  for (const row of rows) {
    const sisa = Math.max(0, Number(row.sisa) || 0);
    if (sisa <= 0) continue;
    const id = row.kontraktorId || "__unknown__";
    const prev = map.get(id) ?? {
      kontraktorNama: row.kontraktorNama || "—",
      jumlahPenawaran: 0,
      piutang: 0,
    };
    map.set(id, {
      kontraktorNama: prev.kontraktorNama || row.kontraktorNama || "—",
      jumlahPenawaran: prev.jumlahPenawaran + 1,
      piutang: prev.piutang + sisa,
    });
  }

  return Array.from(map.entries())
    .map(([kontraktorId, v]) => ({
      kontraktorId,
      kontraktorNama: v.kontraktorNama,
      jumlahPenawaran: v.jumlahPenawaran,
      piutang: v.piutang,
    }))
    .sort((a, b) => b.piutang - a.piutang || a.kontraktorNama.localeCompare(b.kontraktorNama));
}
