import type { BiayaBahanPekerjaan, OngkosTukangPekerjaan } from "@/lib/database.types";

export type ModalItemRingkasan = {
  modal_bahan_rencana: number;
  modal_bahan_beli: number;
  modal_tukang: number;
  /** Bahan aktual (dibeli) + ongkos tukang — modal yang sudah keluar. */
  modal_aktual: number;
  /** Bahan RAB (rencana) + ongkos tukang — modal rencana / estimasi biaya. */
  modal_estimasi: number;
};

/** Alias lama / generik */
export type ModalItem = ModalItemRingkasan;

export type BiayaBahanLike = Pick<
  BiayaBahanPekerjaan,
  "qty" | "harga_rencana" | "harga_beli" | "status"
>;

export type OngkosTukangLike = Pick<OngkosTukangPekerjaan, "jumlah" | "status">;

function n(value: number | string | null | undefined): number {
  const v = Number(value ?? 0);
  return Number.isFinite(v) ? v : 0;
}

/** Group baris biaya/ongkos per pekerjaan_id (tanpa generic — lebih aman di Turbopack). */
export function groupByPekerjaanId<T extends { pekerjaan_id: string }>(
  rows: T[],
): Record<string, T[]> {
  const map: Record<string, T[]> = {};
  for (const row of rows) {
    const list = map[row.pekerjaan_id];
    if (list) list.push(row);
    else map[row.pekerjaan_id] = [row];
  }
  return map;
}

/** Σ (qty × harga_rencana) untuk status RAB (rencana) saja — selaras kolom RAB. */
export function hitungModalBahanRencana(
  rows: Pick<BiayaBahanPekerjaan, "qty" | "harga_rencana" | "status">[],
): number {
  return rows
    .filter((row) => row.status === "rencana")
    .reduce((acc, row) => acc + n(row.qty) * n(row.harga_rencana), 0);
}

/** Σ (qty × harga_beli) untuk status dibeli / Aktual */
export function hitungModalBahanBeli(
  rows: Pick<BiayaBahanPekerjaan, "qty" | "harga_beli" | "status">[],
): number {
  return rows
    .filter((row) => row.status === "dibeli")
    .reduce((acc, row) => acc + n(row.qty) * n(row.harga_beli), 0);
}

/** Σ ongkos RAB (status rencana) */
export function hitungModalTukangRab(
  rows: Pick<OngkosTukangPekerjaan, "jumlah" | "status">[],
): number {
  return rows
    .filter((row) => row.status === "rencana")
    .reduce((acc, row) => acc + n(row.jumlah), 0);
}

/** Σ ongkos Aktual (status dibeli) */
export function hitungModalTukangAktual(
  rows: Pick<OngkosTukangPekerjaan, "jumlah" | "status">[],
): number {
  return rows
    .filter((row) => row.status === "dibeli")
    .reduce((acc, row) => acc + n(row.jumlah), 0);
}

/** @deprecated gunakan hitungModalTukangRab / hitungModalTukangAktual */
export function hitungModalTukang(
  rows: Pick<OngkosTukangPekerjaan, "jumlah" | "status">[],
): number {
  return rows.reduce((acc, row) => acc + n(row.jumlah), 0);
}

export function hitungModalItem(
  bahan: BiayaBahanLike[],
  tukang: OngkosTukangLike[],
): ModalItemRingkasan {
  const modal_bahan_rencana = hitungModalBahanRencana(bahan);
  const modal_bahan_beli = hitungModalBahanBeli(bahan);
  const tukangRab = hitungModalTukangRab(tukang);
  const tukangAktual = hitungModalTukangAktual(tukang);
  const modal_tukang = tukangRab + tukangAktual;
  return {
    modal_bahan_rencana,
    modal_bahan_beli,
    modal_tukang,
    modal_aktual: modal_bahan_beli + tukangAktual,
    modal_estimasi: modal_bahan_rencana + tukangRab,
  };
}

/** Σ modal_aktual beberapa item (penawaran / lokasi) */
export function sumModalAktual(items: Pick<ModalItemRingkasan, "modal_aktual">[]): number {
  return items.reduce((acc, item) => acc + n(item.modal_aktual), 0);
}

export function sumModalEstimasi(
  items: Pick<ModalItemRingkasan, "modal_estimasi">[],
): number {
  return items.reduce((acc, item) => acc + n(item.modal_estimasi), 0);
}

/** Margin = nilai jual − modal aktual */
export function hitungMargin(nilaiJual: number, modalAktual: number): number {
  return n(nilaiJual) - n(modalAktual);
}

/** Alias */
export function marginPenawaran(nilaiJual: number, modalAktual: number): number {
  return hitungMargin(nilaiJual, modalAktual);
}

export type ModalLokasiRingkasan = {
  modal_aktual: number;
  modal_estimasi: number;
};

/**
 * Agregasi modal per pekerjaan_id dari flat list bahan + tukang.
 */
export function rollupModalFromRows(
  bahan: Pick<
    BiayaBahanPekerjaan,
    "pekerjaan_id" | "qty" | "harga_rencana" | "harga_beli" | "status"
  >[],
  tukang: Pick<OngkosTukangPekerjaan, "pekerjaan_id" | "jumlah" | "status">[],
  pekerjaanIds?: string[],
): ModalLokasiRingkasan {
  const ids =
    pekerjaanIds ??
    Array.from(
      new Set([...bahan.map((r) => r.pekerjaan_id), ...tukang.map((r) => r.pekerjaan_id)]),
    );

  const ringkasan = ids.map((id) =>
    hitungModalItem(
      bahan.filter((r) => r.pekerjaan_id === id),
      tukang.filter((r) => r.pekerjaan_id === id),
    ),
  );

  return {
    modal_aktual: sumModalAktual(ringkasan),
    modal_estimasi: sumModalEstimasi(ringkasan),
  };
}

/** @deprecated gunakan rollupModalFromRows */
export function rollupModalAktual(
  bahan: Pick<
    BiayaBahanPekerjaan,
    "pekerjaan_id" | "qty" | "harga_rencana" | "harga_beli" | "status"
  >[],
  tukang: Pick<OngkosTukangPekerjaan, "pekerjaan_id" | "jumlah" | "status">[],
  pekerjaanIds?: string[],
): number {
  return rollupModalFromRows(bahan, tukang, pekerjaanIds).modal_aktual;
}
