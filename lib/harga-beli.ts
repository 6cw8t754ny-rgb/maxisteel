import { formatCurrency, formatDate } from "@/lib/format";

export const HARI_RENTANG_HARGA_BELI = 30;

/** Satu baris dari item PO + header supplier/tanggal/nomor. */
export type HargaBeliTransaksi = {
  barang: string;
  ukuran: string;
  supplier: string;
  hargaSatuan: number;
  qty: number;
  nomorPo: string;
  tanggal: string;
};

export type HargaBeliRingkasan = {
  key: string;
  barang: string;
  ukuran: string;
  hargaMin: number;
  supplierMin: string;
  nomorPoMin: string;
  tanggalMin: string;
  jumlahTransaksi: number;
};

export function tanggalAwalRentang(
  hariIniISO: string,
  hari = HARI_RENTANG_HARGA_BELI,
): string {
  const [y, m, d] = hariIniISO.split("-").map(Number);
  const akhir = new Date(y, m - 1, d);
  const awal = new Date(akhir.getTime() - hari * 24 * 60 * 60 * 1000);
  const yy = awal.getFullYear();
  const mm = String(awal.getMonth() + 1).padStart(2, "0");
  const dd = String(awal.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function keyBarangUkuran(barang: string, ukuran: string) {
  return `${barang.trim().toLowerCase()}||${ukuran.trim().toLowerCase()}`;
}

/** Harga terendah per barang+ukuran (dari transaksi yang sudah difilter rentang). */
export function ringkasHargaBeli(
  rows: HargaBeliTransaksi[],
): HargaBeliRingkasan[] {
  const map = new Map<string, HargaBeliTransaksi[]>();
  for (const row of rows) {
    if (!row.barang.trim() || !(Number(row.hargaSatuan) > 0)) continue;
    const key = keyBarangUkuran(row.barang, row.ukuran);
    const list = map.get(key) ?? [];
    list.push(row);
    map.set(key, list);
  }

  return Array.from(map.entries())
    .map(([key, list]) => {
      const termurah = list.reduce((min, r) =>
        r.hargaSatuan < min.hargaSatuan ? r : min,
      );
      return {
        key,
        barang: termurah.barang,
        ukuran: termurah.ukuran,
        hargaMin: termurah.hargaSatuan,
        supplierMin: termurah.supplier,
        nomorPoMin: termurah.nomorPo,
        tanggalMin: termurah.tanggal,
        jumlahTransaksi: list.length,
      };
    })
    .sort(
      (a, b) =>
        a.barang.localeCompare(b.barang) || a.ukuran.localeCompare(b.ukuran),
    );
}

export function labelHarga(n: number) {
  return formatCurrency(n);
}

export function labelTanggalPo(iso: string) {
  return formatDate(iso);
}
