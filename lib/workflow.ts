import type { Database } from "./database.types";

export type TipePekerjaan = Database["public"]["Enums"]["tipe_pekerjaan"];
export type TahapPekerjaan = Database["public"]["Enums"]["tahap_pekerjaan"];
export type TipePerakitan = Database["public"]["Enums"]["tipe_perakitan"];
export type StatusTahap = Database["public"]["Enums"]["status_tahap"];

export type BobotTahap = Partial<Record<TahapPekerjaan, number>>;

/** Bobot persentase total untuk tipe Jasa. Total = 100. */
export const BOBOT_JASA: BobotTahap = {
  downpayment: 20,
  pengerjaan: 60,
  pembayaran: 20,
};

/** Bobot persentase total untuk tipe Jasa + Bahan. Total = 100. */
export const BOBOT_JASA_BAHAN: BobotTahap = {
  downpayment: 10,
  gambar_kerja: 15,
  perakitan: 25,
  pemasangan: 30,
  finishing: 20,
};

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

type ProgressInput = {
  tipe: TipePekerjaan;
  downpayment: number;
  pengerjaan?: number;
  pembayaran?: number;
  gambarKerja?: number;
  perakitan?: number;
  pemasangan?: number;
  finishing?: number;
};

/** Hitung persentase total pekerjaan (mirror logika database). */
export function hitungPersentaseTotal(input: ProgressInput): number {
  if (input.tipe === "jasa") {
    return clampPersentase(
      input.downpayment * 0.2 +
        (input.pengerjaan ?? 0) * 0.6 +
        (input.pembayaran ?? 0) * 0.2,
    );
  }

  return clampPersentase(
    input.downpayment * 0.1 +
      (input.gambarKerja ?? 0) * 0.15 +
      (input.perakitan ?? 0) * 0.25 +
      (input.pemasangan ?? 0) * 0.3 +
      (input.finishing ?? 0) * 0.2,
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

export type KetersediaanBahan = Database["public"]["Enums"]["ketersediaan_bahan"];

export const OPSI_KETERSEDIAAN_BAHAN: { value: KetersediaanBahan; label: string }[] = [
  { value: "belum", label: "Belum" },
  { value: "sudah", label: "Sudah" },
];

export function labelKetersediaanBahan(value: KetersediaanBahan): string {
  return value === "sudah" ? "Sudah" : "Belum";
}
