import type { AppUserRole } from "@/lib/app-auth";

/**
 * Kebijakan akses untuk /supabase-proxy (browser → Supabase).
 * Proxy memakai service_role, jadi semua pembatasan ada di sini.
 */

const ALL_TABLES = [
  "bahan_alias",
  "bahan_master",
  "biaya_bahan_pekerjaan",
  "downpayment",
  "finishing",
  "gambar_kerja",
  "invoice_penawaran",
  "kontraktor",
  "lokasi",
  "ongkos_tukang_pekerjaan",
  "pekerjaan",
  "pemasangan",
  "pembayaran_penawaran",
  "pengaturan_dokumen",
  "pengaturan_sistem",
  "pengerjaan_jasa",
  "penawaran",
  "perakitan",
  "po_bahan",
  "po_bahan_item",
  "stok_mutasi",
  "surat_jalan",
  "surat_jalan_item",
  "tim_tukang",
] as const;

/** Tabel yang boleh DITULIS drafter (produksi & gambar kerja saja). */
const DRAFTER_WRITE = new Set([
  "biaya_bahan_pekerjaan",
  "finishing",
  "gambar_kerja",
  "ongkos_tukang_pekerjaan",
  "pekerjaan",
  "pemasangan",
  "pengerjaan_jasa",
  "perakitan",
  "tim_tukang",
]);

/** Tabel yang boleh DIBACA drafter (tanpa PO, stok, surat jalan, pengaturan). */
const DRAFTER_READ = new Set([
  ...DRAFTER_WRITE,
  "downpayment",
  "invoice_penawaran",
  "kontraktor",
  "lokasi",
  "pembayaran_penawaran",
  "penawaran",
]);

const TABLES = new Set<string>(ALL_TABLES);

/** Kolom app_user yang boleh dibaca browser (tanpa password_hash). */
const APP_USER_SAFE_COLUMNS = new Set(["id", "display_name", "username", "role"]);

const STORAGE_BUCKETS = new Set(["dokumen-penawaran", "bukti-pembayaran"]);

export type PolicyResult = { ok: true } | { ok: false; status: number; reason: string };

const deny = (status: number, reason: string): PolicyResult => ({
  ok: false,
  status,
  reason,
});

function isRead(method: string) {
  return method === "GET" || method === "HEAD";
}

function appUserSelectIsSafe(search: URLSearchParams): boolean {
  const select = search.get("select");
  if (!select) return false;
  return select
    .split(",")
    .map((c) => c.trim())
    .every((c) => APP_USER_SAFE_COLUMNS.has(c));
}

/**
 * @param segments path setelah /supabase-proxy, mis. ["rest","v1","pekerjaan"]
 */
export function authorizeSupabaseRequest(
  role: AppUserRole,
  method: string,
  segments: string[],
  search: URLSearchParams,
): PolicyResult {
  const [service, version, ...rest] = segments;
  if (version !== "v1" || segments.some((s) => s === ".." || s === "")) {
    return deny(404, "Not found");
  }

  if (service === "rest") {
    const table = rest[0];
    if (!table || rest.length !== 1) return deny(403, "Endpoint tidak diizinkan");

    if (table === "app_user") {
      if (!isRead(method)) return deny(403, "Tabel pengguna hanya lewat server");
      if (role === "drafter") return deny(403, "Akses ditolak");
      return appUserSelectIsSafe(search)
        ? { ok: true }
        : deny(403, "Kolom pengguna tidak diizinkan");
    }

    if (!TABLES.has(table)) return deny(403, "Tabel tidak diizinkan");
    if (role === "drafter") {
      const allowed = isRead(method)
        ? DRAFTER_READ.has(table)
        : DRAFTER_WRITE.has(table);
      if (!allowed) return deny(403, "Akses ditolak untuk role ini");
    }
    return { ok: true };
  }

  if (service === "storage") {
    // /storage/v1/object/<bucket>/...  atau /storage/v1/object/public/<bucket>/...
    if (rest[0] !== "object") return deny(403, "Endpoint storage tidak diizinkan");
    const bucket = rest[1] === "public" ? rest[2] : rest[1];
    if (!bucket || !STORAGE_BUCKETS.has(bucket)) {
      return deny(403, "Bucket tidak diizinkan");
    }
    if (bucket === "bukti-pembayaran" && role === "drafter") {
      return deny(403, "Akses ditolak untuk role ini");
    }
    if (!isRead(method) && role === "drafter" && bucket !== "dokumen-penawaran") {
      return deny(403, "Akses ditolak untuk role ini");
    }
    return { ok: true };
  }

  return deny(403, "Layanan tidak diizinkan");
}
