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

export function labelJenisPembayaran(jenis: PembayaranPenawaran["jenis"]) {
  if (jenis === "dp") return "Downpayment";
  if (jenis === "cicilan_bertahap") return "Cicilan Bertahap";
  return "Pelunasan";
}

export const OPSI_JENIS_PEMBAYARAN: {
  value: PembayaranPenawaran["jenis"];
  label: string;
}[] = [
  { value: "dp", label: "Downpayment" },
  { value: "cicilan_bertahap", label: "Cicilan Bertahap" },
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
): string {
  if (jenis === "cicilan") return "Cicilan";
  if (jenis === "pelunasan") return "Pelunasan";
  return "Utama";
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
