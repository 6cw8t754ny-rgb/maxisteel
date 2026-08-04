import type { Database } from "./database.types";

export type TipePekerjaan = Database["public"]["Enums"]["tipe_pekerjaan"];
export type TahapPekerjaan = Database["public"]["Enums"]["tahap_pekerjaan"];
export type TipePerakitan = Database["public"]["Enums"]["tipe_perakitan"];
export type StatusTahap = Database["public"]["Enums"]["status_tahap"];
export type KetersediaanBahan = Database["public"]["Enums"]["ketersediaan_bahan"];
export type OpsiDownpayment = Database["public"]["Enums"]["opsi_downpayment"];
export type PelunasanPembayaran = Database["public"]["Enums"]["pelunasan_pembayaran"];

export type BobotTahap = Partial<Record<TahapPekerjaan, number>>;

/** Bobot persentase total untuk tipe Jasa (downpayment tidak dihitung). Total maks. 80% sebelum pelunasan. */
export const BOBOT_JASA_ITEM = {
  pengerjaan: 80,
} as const;

/** Bobot persentase total untuk tipe Jasa + Bahan (downpayment tidak dihitung). Total maks. 88% sebelum pelunasan. */
export const BOBOT_JASA_BAHAN_ITEM = {
  ketersediaan_bahan: 11,
  gambar_kerja: 13,
  perakitan: 24,
  pemasangan: 24,
  finishing: 16,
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

/** Kontribusi persentase dari ketersediaan bahan. */
export function kontribusiDariKetersediaan(value: KetersediaanBahan, bobot: number): number {
  return value === "sudah" ? bobot : 0;
}

type ItemProgressInput = {
  tipe: TipePekerjaan;
  pelunasanPembayaran?: PelunasanPembayaran;
  ketersediaanBahan?: KetersediaanBahan;
  pengerjaanJasa?: StatusTahap;
  gambarKerja?: StatusTahap;
  perakitan?: StatusTahap;
  pemasangan?: StatusTahap;
  finishing?: StatusTahap;
};

/** Hitung persentase total pekerjaan dari step & opsi yang tampil per item (mirror DB). */
export function hitungPersentaseItemPekerjaan(input: ItemProgressInput): number {
  if ((input.pelunasanPembayaran ?? "belum") === "sudah") {
    return 100;
  }

  if (input.tipe === "jasa") {
    const status = input.pengerjaanJasa ?? "menunggu";
    return clampPersentase(kontribusiDariStatus(status, BOBOT_JASA_ITEM.pengerjaan));
  }

  return clampPersentase(
    kontribusiDariKetersediaan(
      input.ketersediaanBahan ?? "belum",
      BOBOT_JASA_BAHAN_ITEM.ketersediaan_bahan,
    ) +
      kontribusiDariStatus(input.gambarKerja ?? "menunggu", BOBOT_JASA_BAHAN_ITEM.gambar_kerja) +
      kontribusiDariStatus(input.perakitan ?? "menunggu", BOBOT_JASA_BAHAN_ITEM.perakitan) +
      kontribusiDariStatus(input.pemasangan ?? "menunggu", BOBOT_JASA_BAHAN_ITEM.pemasangan) +
      kontribusiDariStatus(input.finishing ?? "menunggu", BOBOT_JASA_BAHAN_ITEM.finishing),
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
  return tipe === "lokasi" ? "Perakitan di Lokasi" : "Perakitan di Workshop";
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

/** Ketersediaan bahan hanya boleh maju: Belum → Sudah. Sudah permanen. */
export function ketersediaanBolehDipilih(current: KetersediaanBahan, target: KetersediaanBahan): boolean {
  if (current === "sudah") return false;
  return target === "sudah";
}

export function labelKetersediaanBahan(value: KetersediaanBahan): string {
  return value === "sudah" ? "Sudah" : "Belum";
}

export const OPSI_PELUNASAN_PEMBAYARAN: { value: PelunasanPembayaran; label: string }[] = [
  { value: "belum", label: "Belum" },
  { value: "sudah", label: "Sudah" },
];

/** Pelunasan: Belum → Sudah. Sudah permanen. */
export function pelunasanBolehDipilih(
  current: PelunasanPembayaran,
  target: PelunasanPembayaran,
): boolean {
  if (current === "sudah") return false;
  if (target === "belum") return false;
  return true;
}

export function pesanBlokirPelunasan(current: PelunasanPembayaran): string | null {
  if (current === "sudah") return "Sudah dan tidak dapat diubah.";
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
