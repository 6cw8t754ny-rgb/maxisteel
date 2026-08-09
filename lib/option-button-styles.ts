/** Warna background tombol opsi saat aktif / terkunci */
const ACTIVE_BG: Record<string, string> = {
  tidak: "border-red-500 bg-red-300",
  ada: "border-green-500 bg-green-300",
  menunggu: "border-red-500 bg-red-300",
  proses: "border-yellow-400 bg-yellow-200",
  lengkap: "border-green-500 bg-green-300",
  selesai: "border-green-500 bg-green-300",
  belum: "border-red-500 bg-red-300",
  sudah: "border-green-500 bg-green-300",
  lokasi: "border-sky-400 bg-sky-200",
  workshop: "border-amber-400 bg-amber-200",
};

function activeBg(value: string): string {
  return ACTIVE_BG[value] ?? "border-slate-900 bg-slate-200";
}

export function optionButtonActiveClasses(value: string): string {
  return `${activeBg(value)} text-black`;
}

export function optionButtonLockedClasses(value: string): string {
  return `cursor-not-allowed ${activeBg(value)} text-black opacity-90`;
}

export const optionButtonInactiveClasses =
  "border-slate-200 bg-white text-black hover:bg-slate-50";

export const optionButtonDisabledInactiveClasses =
  "cursor-not-allowed border-slate-100 bg-slate-50 text-black";

export const optionButtonUnselectableClasses =
  "cursor-default border-slate-100 bg-slate-50 text-black";

/** Badge status read-only — warna sama dengan tombol aktif di desktop. */
export function optionStatusBadgeClasses(value: string): string {
  return `inline-flex items-center rounded-lg border px-2.5 py-1 text-xs font-medium ${activeBg(value)} text-black`;
}

export function labelStatusOpsi(value: string): string {
  const labels: Record<string, string> = {
    belum: "Belum",
    sudah: "Sudah",
    menunggu: "Menunggu",
    proses: "Proses",
    lengkap: "Selesai",
    selesai: "Selesai",
    tidak: "Tidak",
    ada: "Ada",
    lokasi: "Lokasi",
    workshop: "Workshop",
  };
  return labels[value] ?? value;
}
