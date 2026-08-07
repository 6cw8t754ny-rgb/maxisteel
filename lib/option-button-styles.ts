/** Warna background tombol opsi saat aktif / terkunci */
const ACTIVE_BG: Record<string, string> = {
  tidak: "border-red-400 bg-red-200",
  ada: "border-green-400 bg-green-200",
  menunggu: "border-red-400 bg-red-200",
  proses: "border-yellow-400 bg-yellow-200",
  lengkap: "border-green-400 bg-green-200",
  belum: "border-red-400 bg-red-200",
  sudah: "border-green-400 bg-green-200",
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
