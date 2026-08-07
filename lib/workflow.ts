import type { Database } from "./database.types";

export type TipePekerjaan = Database["public"]["Enums"]["tipe_pekerjaan"];
export type TahapPekerjaan = Database["public"]["Enums"]["tahap_pekerjaan"];
export type TipePerakitan = Database["public"]["Enums"]["tipe_perakitan"];
export type StatusTahap = Database["public"]["Enums"]["status_tahap"];
export type KetersediaanBahan = Database["public"]["Enums"]["ketersediaan_bahan"];
export type OpsiDownpayment = Database["public"]["Enums"]["opsi_downpayment"];
export type OpsiCatDasarBahan = Database["public"]["Enums"]["opsi_cat_dasar_bahan"];
export type OpsiInvoice = Database["public"]["Enums"]["opsi_invoice"];
export type PelunasanPembayaran = Database["public"]["Enums"]["pelunasan_pembayaran"];

export type BobotTahap = Partial<Record<TahapPekerjaan, number>>;

/** Bobot persentase total untuk tipe Jasa (downpayment tidak dihitung). Total 100%. */
export const BOBOT_JASA_ITEM = {
  pengerjaan: 70,
  invoice: 15,
  pelunasan: 15,
} as const;

/** Bobot persentase total untuk tipe Jasa + Bahan (downpayment tidak dihitung). Total 100%. */
export const BOBOT_JASA_BAHAN_ITEM = {
  ketersediaan_bahan: 8,
  cat_dasar_bahan: 8,
  gambar_kerja: 12,
  perakitan: 18,
  pemasangan: 18,
  finishing: 12,
  invoice: 12,
  pelunasan: 12,
} as const;

export const TAHAP_JASA: TahapPekerjaan[] = [
  "downpayment",
  "pengerjaan",
  "selesai",
  "pembayaran",
];

export const TAHAP_JASA_BAHAN: TahapPekerjaan[] = [
  "downpayment",
  "gambar_kerja",
  "perakitan",
  "pemasangan",
  "finishing",
  "selesai",
];

export function statusDariPersentase(persentase: number): StatusTahap {
  if (persentase === 0) return "menunggu";
  if (persentase === 100) return "lengkap";
  return "proses";
}

/** Persentase yang disimpan ke DB saat user memilih status tahap. */
export function persentaseDariStatus(status: StatusTahap): number {
  if (status === "menunggu") return 0;
  if (status === "lengkap") return 100;
  return 50;
}

export const OPSI_STATUS_TAHAP: { value: StatusTahap; label: string }[] = [
  { value: "menunggu", label: "Menunggu" },
  { value: "proses", label: "Proses" },
  { value: "lengkap", label: "Selesai" },
];

export function labelStatusTahap(status: StatusTahap | string): string {
  const labels: Record<StatusTahap, string> = {
    menunggu: "Menunggu",
    proses: "Proses",
    lengkap: "Selesai",
  };
  return labels[status as StatusTahap] ?? status;
}

export function clampPersentase(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function hitungPersentaseDariJumlah(
  jumlah: number,
  jumlahTarget: number,
): number {
  if (jumlahTarget <= 0) return 0;
  return clampPersentase((jumlah / jumlahTarget) * 100);
}

/** Kontribusi persentase dari status tahap (0 / setengah bobot / penuh bobot). */
export function kontribusiDariStatus(status: StatusTahap, bobot: number): number {
  if (status === "menunggu") return 0;
  if (status === "proses") return bobot * 0.5;
  return bobot;
}

/** Kontribusi persentase dari opsi Belum / Sudah. */
export function kontribusiDariOpsiBelumSudah(
  value: "belum" | "sudah",
  bobot: number,
): number {
  return value === "sudah" ? bobot : 0;
}

/** Kontribusi persentase dari ketersediaan bahan. */
export function kontribusiDariKetersediaan(value: KetersediaanBahan, bobot: number): number {
  return kontribusiDariOpsiBelumSudah(value, bobot);
}

/** @deprecated gunakan kontribusiDariOpsiBelumSudah */
export function kontribusiDariInvoice(value: OpsiInvoice, bobot: number): number {
  return kontribusiDariOpsiBelumSudah(value, bobot);
}

type ItemProgressInput = {
  tipe: TipePekerjaan;
  pelunasanPembayaran?: PelunasanPembayaran;
  invoice?: OpsiInvoice;
  ketersediaanBahan?: KetersediaanBahan;
  catDasarBahan?: OpsiCatDasarBahan;
  pengerjaanJasa?: StatusTahap;
  gambarKerja?: StatusTahap;
  perakitan?: StatusTahap;
  pemasangan?: StatusTahap;
  finishing?: StatusTahap;
};

/** Hitung persentase total dari ketersediaan/pengerjaan sampai pelunasan (mirror DB). */
export function hitungPersentaseItemPekerjaan(input: ItemProgressInput): number {
  const invoice = input.invoice ?? "belum";
  const pelunasan = input.pelunasanPembayaran ?? "belum";

  if (input.tipe === "jasa") {
    // Jasa: Pengerjaan selesai → progress 100%
    if ((input.pengerjaanJasa ?? "menunggu") === "lengkap") {
      return 100;
    }

    return clampPersentase(
      kontribusiDariStatus(input.pengerjaanJasa ?? "menunggu", BOBOT_JASA_ITEM.pengerjaan) +
        kontribusiDariOpsiBelumSudah(invoice, BOBOT_JASA_ITEM.invoice) +
        kontribusiDariOpsiBelumSudah(pelunasan, BOBOT_JASA_ITEM.pelunasan),
    );
  }

  // Jasa + Bahan: Finishing selesai → progress 100%
  if ((input.finishing ?? "menunggu") === "lengkap") {
    return 100;
  }

  return clampPersentase(
    kontribusiDariOpsiBelumSudah(
      input.ketersediaanBahan ?? "belum",
      BOBOT_JASA_BAHAN_ITEM.ketersediaan_bahan,
    ) +
      kontribusiDariOpsiBelumSudah(
        input.catDasarBahan ?? "belum",
        BOBOT_JASA_BAHAN_ITEM.cat_dasar_bahan,
      ) +
      kontribusiDariStatus(input.gambarKerja ?? "menunggu", BOBOT_JASA_BAHAN_ITEM.gambar_kerja) +
      kontribusiDariStatus(input.perakitan ?? "menunggu", BOBOT_JASA_BAHAN_ITEM.perakitan) +
      kontribusiDariStatus(input.pemasangan ?? "menunggu", BOBOT_JASA_BAHAN_ITEM.pemasangan) +
      kontribusiDariStatus(input.finishing ?? "menunggu", BOBOT_JASA_BAHAN_ITEM.finishing) +
      kontribusiDariOpsiBelumSudah(invoice, BOBOT_JASA_BAHAN_ITEM.invoice) +
      kontribusiDariOpsiBelumSudah(pelunasan, BOBOT_JASA_BAHAN_ITEM.pelunasan),
  );
}

export function tahapBerikutnya(
  tipe: TipePekerjaan,
  tahapSaatIni: TahapPekerjaan,
): TahapPekerjaan | null {
  const alur = tipe === "jasa" ? TAHAP_JASA : TAHAP_JASA_BAHAN;
  const index = alur.indexOf(tahapSaatIni);

  if (index === -1 || index === alur.length - 1) {
    return null;
  }

  return alur[index + 1];
}

/** Tahap boleh lanjut jika status tahap saat ini = selesai (lengkap). */
export function bolehLanjutTahap(statusTahapSaatIni: StatusTahap): boolean {
  return statusTahapSaatIni === "lengkap";
}

export function labelTahap(tahap: TahapPekerjaan): string {
  const labels: Record<TahapPekerjaan, string> = {
    downpayment: "Downpayment",
    pengerjaan: "Pengerjaan",
    gambar_kerja: "Gambar Kerja",
    perakitan: "Perakitan",
    pemasangan: "Pemasangan",
    finishing: "Finishing",
    selesai: "Selesai",
    pembayaran: "Pembayaran",
  };

  return labels[tahap];
}

export function labelTipePekerjaan(tipe: TipePekerjaan): string {
  return tipe === "jasa" ? "Jasa" : "Jasa + Bahan";
}

export function labelTipePerakitan(tipe: TipePerakitan): string {
  return tipe === "lokasi" ? "Lokasi" : "Workshop";
}

export const OPSI_TIPE_PERAKITAN: { value: TipePerakitan; label: string }[] = [
  { value: "lokasi", label: "Lokasi" },
  { value: "workshop", label: "Workshop" },
];

export function tipePerakitanAtauWorkshop(
  value: TipePerakitan | null | undefined,
): TipePerakitan {
  return value ?? "workshop";
}

export type { ItemProgressInput };

export const OPSI_DOWNPAYMENT: { value: OpsiDownpayment; label: string }[] = [
  { value: "tidak", label: "Tidak" },
  { value: "ada", label: "Ada" },
];

export function labelOpsiDownpayment(value: OpsiDownpayment): string {
  return value === "ada" ? "Ada" : "Tidak";
}

export const OPSI_KETERSEDIAAN_BAHAN: { value: KetersediaanBahan; label: string }[] = [
  { value: "belum", label: "Belum" },
  { value: "sudah", label: "Sudah" },
];

/** Sementara tidak dikunci — Belum/Sudah bisa diganti bebas. */
export function ketersediaanBolehDipilih(_current: KetersediaanBahan, _target: KetersediaanBahan): boolean {
  return true;
}

export function labelKetersediaanBahan(value: KetersediaanBahan): string {
  return value === "sudah" ? "Sudah" : "Belum";
}

export const OPSI_CAT_DASAR_BAHAN: { value: OpsiCatDasarBahan; label: string }[] = [
  { value: "belum", label: "Belum" },
  { value: "sudah", label: "Sudah" },
];

export function catDasarAtauBelum(value: OpsiCatDasarBahan | null | undefined): OpsiCatDasarBahan {
  return value ?? "belum";
}

export function labelCatDasarBahan(value: OpsiCatDasarBahan): string {
  return value === "sudah" ? "Sudah" : "Belum";
}

export const OPSI_INVOICE: { value: OpsiInvoice; label: string }[] = [
  { value: "belum", label: "Belum" },
  { value: "sudah", label: "Sudah" },
];

/** Sementara tidak dikunci — Belum/Sudah bisa diganti bebas. */
export function invoiceBolehDipilih(_current: OpsiInvoice, _target: OpsiInvoice): boolean {
  return true;
}

export function pesanBlokirInvoice(_current: OpsiInvoice): string | null {
  return null;
}

export function labelInvoice(value: OpsiInvoice): string {
  return value === "sudah" ? "Sudah" : "Belum";
}

export function invoiceAtauBelum(value: OpsiInvoice | null | undefined): OpsiInvoice {
  return value ?? "belum";
}

export const OPSI_PELUNASAN_PEMBAYARAN: { value: PelunasanPembayaran; label: string }[] = [
  { value: "belum", label: "Belum" },
  { value: "sudah", label: "Sudah" },
];

/** Sementara tidak dikunci — Belum/Sudah bisa diganti bebas. */
export function pelunasanBolehDipilih(
  _current: PelunasanPembayaran,
  _target: PelunasanPembayaran,
): boolean {
  return true;
}

export function pesanBlokirPelunasan(_current: PelunasanPembayaran): string | null {
  return null;
}

export function downpaymentAtauTidak(
  value: OpsiDownpayment | null | undefined,
): OpsiDownpayment {
  return value ?? "tidak";
}

export function labelPelunasanPembayaran(value: PelunasanPembayaran): string {
  return value === "sudah" ? "Sudah" : "Belum";
}

/** Fallback aman jika kolom belum tersedia di DB. */
export function pelunasanAtauBelum(
  value: PelunasanPembayaran | null | undefined,
): PelunasanPembayaran {
  return value ?? "belum";
}
