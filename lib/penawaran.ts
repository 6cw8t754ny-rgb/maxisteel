import type {
  InvoicePenawaran,
  PembayaranPenawaran,
  Penawaran,
} from "@/lib/database.types";
import { clampPersentase, hitungPersentaseDariJumlah } from "@/lib/workflow";

export function sumHargaJualPekerjaan(
  rows: { harga_jual?: number | null }[],
): number {
  return rows.reduce((acc, row) => acc + Number(row.harga_jual || 0), 0);
}

export function sumPembayaran(
  rows: PembayaranPenawaran[],
  jenis: PembayaranPenawaran["jenis"],
) {
  return rows
    .filter((row) => row.jenis === jenis)
    .reduce((acc, row) => acc + Number(row.jumlah), 0);
}

/** DP yang ditagih default = 50% dari nilai total penawaran. */
export const PERSEN_DP_DEFAULT = 0.5;

export function nilaiDpDefault(nilaiTotal: number) {
  const total = Number(nilaiTotal) || 0;
  if (total <= 0) return 0;
  return Math.round(total * PERSEN_DP_DEFAULT);
}

/** Total = Jumlah harga − Diskon (tidak negatif). */
export function hitungTotalPenawaran(jumlahHarga: number, diskon: number) {
  return Math.max(0, (Number(jumlahHarga) || 0) - (Number(diskon) || 0));
}

export function sumNilaiInvoice(
  invoices: Pick<InvoicePenawaran, "jenis" | "nilai">[],
  jenis: InvoicePenawaran["jenis"] | InvoicePenawaran["jenis"][],
) {
  const want = Array.isArray(jenis) ? jenis : [jenis];
  return invoices
    .filter((row) => want.includes(row.jenis))
    .reduce((acc, row) => acc + (Number(row.nilai) || 0), 0);
}

/**
 * Pelunasan yang ditagih = total penawaran − DP − semua cicilan (berdasarkan invoice).
 * Juga dipakai sebagai sisa belum ditagih (saran nilai cicilan berikutnya).
 */
export function nilaiPelunasanDariInvoice(
  nilaiTotal: number,
  invoices: Pick<InvoicePenawaran, "jenis" | "nilai">[],
) {
  const total = Number(nilaiTotal) || 0;
  const dp = sumNilaiInvoice(invoices, "utama");
  const cicilan = sumNilaiInvoice(invoices, "cicilan");
  return Math.max(0, total - dp - cicilan);
}

/** Total nilai invoice yang sudah dibuat (semua jenis). */
export function sumSemuaNilaiInvoice(
  invoices: Pick<InvoicePenawaran, "nilai">[],
) {
  return invoices.reduce((acc, row) => acc + (Number(row.nilai) || 0), 0);
}

/**
 * Riwayat invoice sampai (inkl.) invoice saat ini — untuk ringkasan PDF.
 * Invoice belakangan tidak ikut, agar PDF DP tidak berubah setelah cicilan.
 */
export function riwayatInvoiceSampai(
  invoices: Pick<
    InvoicePenawaran,
    "id" | "jenis" | "nilai" | "tanggal" | "created_at"
  >[],
  current: Pick<InvoicePenawaran, "id" | "tanggal" | "created_at">,
) {
  const key = (r: { tanggal: string; created_at: string; id: string }) =>
    `${r.tanggal}|${r.created_at}|${r.id}`;
  const currentKey = key(current);
  return invoices
    .filter((row) => key(row) <= currentKey)
    .slice()
    .sort(
      (a, b) =>
        a.tanggal.localeCompare(b.tanggal) ||
        a.created_at.localeCompare(b.created_at) ||
        a.id.localeCompare(b.id),
    )
    .map((row) => ({
      id: row.id,
      jenis: row.jenis,
      nilai: Number(row.nilai) || 0,
      tanggal: row.tanggal,
    }));
}

/** @deprecated pakai sumNilaiInvoiceSebelum — menghitung semua invoice lain termasuk yang belakangan. */
export function sumNilaiInvoiceSelain(
  invoices: Pick<InvoicePenawaran, "id" | "nilai">[],
  excludeId: string | null | undefined,
) {
  return invoices
    .filter((row) => !excludeId || row.id !== excludeId)
    .reduce((acc, row) => acc + (Number(row.nilai) || 0), 0);
}

export function ringkasanKeuanganPenawaran(
  penawaran: Pick<Penawaran, "nilai_total">,
  pembayaran: PembayaranPenawaran[],
) {
  const dpTerbayar = sumPembayaran(pembayaran, "dp");
  const cicilanBertahapTerbayar = sumPembayaran(pembayaran, "cicilan_bertahap");
  const pelunasanTerbayar = sumPembayaran(pembayaran, "pelunasan");
  const nilaiTotal = Number(penawaran.nilai_total);
  const totalTerbayar = dpTerbayar + cicilanBertahapTerbayar + pelunasanTerbayar;
  const sisaTagihan = Math.max(0, nilaiTotal - totalTerbayar);
  const nonDpTerbayar = cicilanBertahapTerbayar + pelunasanTerbayar;
  const setelahDp = Math.max(0, nilaiTotal - dpTerbayar);
  const sisaSetelahDp = Math.max(0, setelahDp - nonDpTerbayar);

  return {
    nilaiTotal,
    dpTerbayar,
    cicilanBertahapTerbayar,
    pelunasanTerbayar,
    targetPelunasan: setelahDp,
    sisaPelunasan: sisaSetelahDp,
    totalTerbayar,
    sisaTagihan,
    dpLunas: dpTerbayar > 0,
    pelunasanLunas: nilaiTotal > 0 && totalTerbayar >= nilaiTotal,
    /** Persentase terhadap nilai total penawaran */
    pctDp: hitungPersentaseDariJumlah(dpTerbayar, nilaiTotal),
    pctCicilan: hitungPersentaseDariJumlah(cicilanBertahapTerbayar, nilaiTotal),
    pctPelunasan: hitungPersentaseDariJumlah(pelunasanTerbayar, nilaiTotal),
    pctTotalBayar: hitungPersentaseDariJumlah(totalTerbayar, nilaiTotal),
  };
}

/** Rata-rata progress item pekerjaan (0–100). */
export function rataRataProgressPekerjaan(
  rows: { persentase_total: number }[],
): number {
  if (rows.length === 0) return 0;
  const sum = rows.reduce((acc, row) => acc + Number(row.persentase_total || 0), 0);
  return clampPersentase(sum / rows.length);
}

/** Gabungan progress keuangan (pembayaran) + pekerjaan, bobot sama 50:50. */
export function persentaseGabunganKeuanganPekerjaan(
  pctKeuangan: number,
  pctPekerjaan: number,
): number {
  return clampPersentase((Number(pctKeuangan) + Number(pctPekerjaan)) / 2);
}

/** Rata-rata beberapa persentase (mis. progress keseluruhan proyek dari tiap penawaran). */
export function rataRataPersentase(values: number[]): number {
  if (values.length === 0) return 0;
  return clampPersentase(values.reduce((acc, v) => acc + Number(v || 0), 0) / values.length);
}

export function labelStatusDokumen(status: InvoicePenawaran["status"]) {
  return status === "terbit" ? "Terbit" : "Draft";
}

export function labelStatusSuratJalan(status: string) {
  if (status === "dikirim") return "Dikirim";
  if (status === "diterima") return "Diterima";
  return "Draft";
}

export function labelStatusPoBahan(status: string) {
  if (status === "dipesan") return "Dipesan";
  if (status === "diterima") return "Diterima";
  return "Draft";
}

export function labelJenisPembayaran(
  jenis: PembayaranPenawaran["jenis"],
  urutanCicilan?: number | null,
) {
  if (jenis === "dp") return "Pembayaran DP";
  if (jenis === "cicilan_bertahap") {
    return urutanCicilan && urutanCicilan > 0
      ? `Cicilan ${urutanCicilan}`
      : "Cicilan";
  }
  return "Pelunasan";
}

/** Urutan Cicilan N dari riwayat pembayaran (1-based). */
export function nomorUrutCicilanPembayaran(
  rows: Pick<PembayaranPenawaran, "id" | "jenis" | "tanggal_bayar" | "created_at">[],
  pembayaranId: string,
): number | null {
  const cicilan = rows
    .filter((r) => r.jenis === "cicilan_bertahap")
    .slice()
    .sort(
      (a, b) =>
        a.tanggal_bayar.localeCompare(b.tanggal_bayar) ||
        a.created_at.localeCompare(b.created_at) ||
        a.id.localeCompare(b.id),
    );
  const idx = cicilan.findIndex((r) => r.id === pembayaranId);
  return idx >= 0 ? idx + 1 : null;
}

export function nextNomorCicilanPembayaran(
  rows: Pick<PembayaranPenawaran, "jenis">[],
) {
  return rows.filter((r) => r.jenis === "cicilan_bertahap").length + 1;
}

export const OPSI_JENIS_PEMBAYARAN: {
  value: PembayaranPenawaran["jenis"];
  label: string;
}[] = [
  { value: "dp", label: "Pembayaran DP" },
  { value: "cicilan_bertahap", label: "Cicilan" },
  { value: "pelunasan", label: "Pelunasan" },
];

/** Invoice utama/cicilan terbit → bobot invoice item = Sudah. */
export function opsiInvoiceDariDokumen(
  invoices:
    | Pick<InvoicePenawaran, "status" | "jenis">
    | Pick<InvoicePenawaran, "status" | "jenis">[]
    | null
    | undefined,
): "belum" | "sudah" {
  const list = Array.isArray(invoices)
    ? invoices
    : invoices
      ? [invoices]
      : [];
  const ada = list.some(
    (inv) =>
      inv.status === "terbit" &&
      (inv.jenis === "utama" ||
        inv.jenis === "cicilan" ||
        /* data lama tanpa jenis di cache */ !inv.jenis),
  );
  return ada ? "sudah" : "belum";
}

export function labelJenisInvoice(
  jenis: InvoicePenawaran["jenis"] | null | undefined,
  urutanCicilan?: number | null,
): string {
  if (jenis === "cicilan") {
    return urutanCicilan && urutanCicilan > 0
      ? `Cicilan ${urutanCicilan}`
      : "Cicilan";
  }
  if (jenis === "pelunasan") return "Pelunasan";
  return "Pembayaran DP";
}

/** Urutan Cicilan N dari daftar invoice (1-based). */
export function nomorUrutCicilanInvoice(
  invoices: Pick<
    InvoicePenawaran,
    "id" | "jenis" | "tanggal" | "created_at"
  >[],
  invoiceId: string,
): number | null {
  const cicilan = invoices
    .filter((r) => r.jenis === "cicilan")
    .slice()
    .sort(
      (a, b) =>
        a.tanggal.localeCompare(b.tanggal) ||
        a.created_at.localeCompare(b.created_at) ||
        a.id.localeCompare(b.id),
    );
  const idx = cicilan.findIndex((r) => r.id === invoiceId);
  return idx >= 0 ? idx + 1 : null;
}

export function nextNomorCicilanInvoice(
  invoices: Pick<InvoicePenawaran, "jenis">[],
) {
  return invoices.filter((r) => r.jenis === "cicilan").length + 1;
}

/** Pelunasan lunas di penawaran → bobot pelunasan item = Sudah. */
export function opsiPelunasanDariRingkasan(
  ringkasan: ReturnType<typeof ringkasanKeuanganPenawaran> | null | undefined,
): "belum" | "sudah" {
  return ringkasan?.pelunasanLunas ? "sudah" : "belum";
}

/** Ada cicilan DP / target terpenuhi → opsi DP item = Ada. */
export function opsiDownpaymentDariRingkasan(
  ringkasan: ReturnType<typeof ringkasanKeuanganPenawaran> | null | undefined,
): "ada" | "tidak" {
  if (!ringkasan) return "tidak";
  return ringkasan.dpTerbayar > 0 || ringkasan.dpLunas ? "ada" : "tidak";
}
