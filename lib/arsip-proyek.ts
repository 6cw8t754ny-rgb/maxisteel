import { addDaysISO, compareISODate } from "@/lib/finance";
import { todayLocalISO } from "@/lib/format";

/** Setelah 100% + lunas, entri pindah ke Arsip setelah N hari. */
export const HARI_SEBELUM_ARSIP = 7;

export type StatusArsip = {
  /** Progress gabungan 100% dan pembayaran lunas. */
  selesaiTotal: boolean;
  /** Tanggal acuan selesai (biasanya tanggal bayar terakhir). */
  selesaiPada: string | null;
  /** Tanggal mulai masuk arsip (= selesaiPada + 7). */
  arsipPada: string | null;
  /** Sudah lewat masa tunggu → sembunyikan dari daftar aktif. */
  diArsip: boolean;
};

export function statusArsipDariSelesai(input: {
  pctGabungan: number;
  pelunasanLunas: boolean;
  /** ISO date YYYY-MM-DD — tanggal pembayaran terakhir saat lunas. */
  tanggalBayarTerakhir: string | null;
  today?: string;
}): StatusArsip {
  const today = input.today ?? todayLocalISO();
  const selesaiTotal =
    Number(input.pctGabungan) >= 100 && Boolean(input.pelunasanLunas);

  if (!selesaiTotal) {
    return {
      selesaiTotal: false,
      selesaiPada: null,
      arsipPada: null,
      diArsip: false,
    };
  }

  const selesaiPada = input.tanggalBayarTerakhir || today;
  const arsipPada = addDaysISO(selesaiPada, HARI_SEBELUM_ARSIP);
  const diArsip = compareISODate(today, arsipPada) >= 0;

  return { selesaiTotal: true, selesaiPada, arsipPada, diArsip };
}

/** Lokasi/kontraktor masuk arsip hanya jika semua anak sudah di arsip. */
export function semuaAnakDiArsip(
  anak: { diArsip: boolean }[],
): boolean {
  if (anak.length === 0) return false;
  return anak.every((a) => a.diArsip);
}

/** Tanggal bayar terakhir dari daftar pembayaran. */
export function tanggalBayarTerakhirDari(
  pembayaran: { tanggal_bayar?: string | null; tanggal?: string | null }[],
): string | null {
  let max: string | null = null;
  for (const row of pembayaran) {
    const raw = (row.tanggal_bayar || row.tanggal || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}/.test(raw)) continue;
    const d = raw.slice(0, 10);
    if (!max || compareISODate(d, max) > 0) max = d;
  }
  return max;
}
