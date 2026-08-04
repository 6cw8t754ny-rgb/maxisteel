import type { KetersediaanBahan, OpsiDownpayment, PelunasanPembayaran } from "@/lib/workflow";

const DP_KEY = "maxisteel-opsi-downpayment";
const PP_KEY = "maxisteel-pelunasan-pembayaran";
const KB_KEY = "maxisteel-ketersediaan-bahan";

function readMap(key: string): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

function writeMap(key: string, map: Record<string, string>) {
  if (typeof window === "undefined") return;
  localStorage.setItem(key, JSON.stringify(map));
}

function setValue(key: string, pekerjaanId: string, value: string) {
  const map = readMap(key);
  map[pekerjaanId] = value;
  writeMap(key, map);
}

export function isMissingColumnError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("opsi_downpayment") ||
    lower.includes("pelunasan_pembayaran") ||
    lower.includes("ketersediaan_bahan") ||
    lower.includes("schema cache") ||
    lower.includes("column") ||
    lower.includes("pgrst204")
  );
}

export function getLocalOpsiDownpayment(pekerjaanId: string): OpsiDownpayment | null {
  const value = readMap(DP_KEY)[pekerjaanId];
  return value === "ada" || value === "tidak" ? value : null;
}

export function setLocalOpsiDownpayment(pekerjaanId: string, value: OpsiDownpayment) {
  setValue(DP_KEY, pekerjaanId, value);
}

export function getLocalPelunasan(pekerjaanId: string): PelunasanPembayaran | null {
  const value = readMap(PP_KEY)[pekerjaanId];
  return value === "belum" || value === "sudah" ? value : null;
}

export function setLocalPelunasan(pekerjaanId: string, value: PelunasanPembayaran) {
  setValue(PP_KEY, pekerjaanId, value);
}

export function getLocalKetersediaanBahan(pekerjaanId: string): KetersediaanBahan | null {
  const value = readMap(KB_KEY)[pekerjaanId];
  return value === "belum" || value === "sudah" ? value : null;
}

export function setLocalKetersediaanBahan(pekerjaanId: string, value: KetersediaanBahan) {
  setValue(KB_KEY, pekerjaanId, value);
}

export function mergePekerjaanOpsi<T extends {
  id: string;
  opsi_downpayment?: OpsiDownpayment | null;
  pelunasan_pembayaran?: PelunasanPembayaran | null;
  ketersediaan_bahan?: KetersediaanBahan | null;
}>(item: T): T {
  const localDp = getLocalOpsiDownpayment(item.id);
  const localPp = getLocalPelunasan(item.id);
  const localKb = getLocalKetersediaanBahan(item.id);

  return {
    ...item,
    opsi_downpayment: item.opsi_downpayment ?? localDp ?? "tidak",
    pelunasan_pembayaran: item.pelunasan_pembayaran ?? localPp ?? "belum",
    ketersediaan_bahan: item.ketersediaan_bahan ?? localKb ?? "belum",
  };
}
