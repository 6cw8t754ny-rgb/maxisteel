import type {
  KetersediaanBahan,
  OpsiCatDasarBahan,
  OpsiDownpayment,
  OpsiInvoice,
  PelunasanPembayaran,
} from "@/lib/workflow";

const DP_KEY = "maxisteel-opsi-downpayment";
const PP_KEY = "maxisteel-pelunasan-pembayaran";
const KB_KEY = "maxisteel-ketersediaan-bahan";
const CD_KEY = "maxisteel-cat-dasar-bahan";
const IV_KEY = "maxisteel-invoice";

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
    lower.includes("schema cache") ||
    lower.includes("pgrst204") ||
    (lower.includes("column") &&
      (lower.includes("opsi_downpayment") ||
        lower.includes("pelunasan_pembayaran") ||
        lower.includes("ketersediaan_bahan") ||
        lower.includes("cat_dasar_bahan") ||
        lower.includes("opsi_cat_dasar_bahan") ||
        lower.includes("invoice") ||
        lower.includes("opsi_invoice")))
  );
}

/** Error DB yang mengunci opsi (trigger lama) — UI tetap boleh simpan lokal sementara. */
export function isOpsiLockError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("tidak dapat diubah") ||
    lower.includes("hanya bisa sudah") ||
    lower.includes("downpayment") ||
    lower.includes("cegah_undo")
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

export function getLocalCatDasarBahan(pekerjaanId: string): OpsiCatDasarBahan | null {
  const value = readMap(CD_KEY)[pekerjaanId];
  return value === "belum" || value === "sudah" ? value : null;
}

export function setLocalCatDasarBahan(pekerjaanId: string, value: OpsiCatDasarBahan) {
  setValue(CD_KEY, pekerjaanId, value);
}

export function getLocalInvoice(pekerjaanId: string): OpsiInvoice | null {
  const value = readMap(IV_KEY)[pekerjaanId];
  return value === "belum" || value === "sudah" ? value : null;
}

export function setLocalInvoice(pekerjaanId: string, value: OpsiInvoice) {
  setValue(IV_KEY, pekerjaanId, value);
}

export function mergePekerjaanOpsi<T extends {
  id: string;
  opsi_downpayment?: OpsiDownpayment | null;
  pelunasan_pembayaran?: PelunasanPembayaran | null;
  ketersediaan_bahan?: KetersediaanBahan | null;
  cat_dasar_bahan?: OpsiCatDasarBahan | null;
  invoice?: OpsiInvoice | null;
}>(item: T): T {
  const localDp = getLocalOpsiDownpayment(item.id);
  const localPp = getLocalPelunasan(item.id);
  const localKb = getLocalKetersediaanBahan(item.id);
  const localCd = getLocalCatDasarBahan(item.id);
  const localIv = getLocalInvoice(item.id);

  // Prefer local override agar UI tetap bisa diganti meski trigger DB lama masih aktif.
  return {
    ...item,
    opsi_downpayment: localDp ?? item.opsi_downpayment ?? "tidak",
    pelunasan_pembayaran: localPp ?? item.pelunasan_pembayaran ?? "belum",
    ketersediaan_bahan: localKb ?? item.ketersediaan_bahan ?? "belum",
    cat_dasar_bahan: localCd ?? item.cat_dasar_bahan ?? "belum",
    invoice: localIv ?? item.invoice ?? "belum",
  };
}
