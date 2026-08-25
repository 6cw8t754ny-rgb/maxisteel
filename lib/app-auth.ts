import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "crypto";

export type AppUserRole = "pimpinan" | "supervisor" | "admin" | "drafter";

export type AppUser = {
  id: string;
  username: string;
  display_name: string;
  role: AppUserRole;
  aktif: boolean;
};

export const APP_AUTH_COOKIE = "maxisteel_app_auth";
export const APP_AUTH_MAX_AGE = 60 * 60 * 24 * 14;

const SESSION_PREFIX = "maxisteel-user-session-v1";

export const APP_USER_ROLES: AppUserRole[] = [
  "pimpinan",
  "supervisor",
  "admin",
  "drafter",
];

export function sessionSecret(): string {
  return (
    process.env.APP_AUTH_SECRET ||
    "maxisteel-dev-session-secret-change-me"
  );
}

/** scrypt$N$r$p$saltHex$hashHex */
export function hashPassword(password: string): string {
  const N = 16384;
  const r = 8;
  const p = 1;
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 32, { N, r, p });
  return `scrypt$${N}$${r}$${p}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = Buffer.from(parts[4], "hex");
  const expected = Buffer.from(parts[5], "hex");
  if (!salt.length || !expected.length) return false;
  try {
    const actual = scryptSync(password, salt, expected.length, { N, r, p });
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/** Cookie value: userId.role.hmacHex */
export function createSessionToken(userId: string, role: AppUserRole): string {
  const sig = createHmac("sha256", sessionSecret())
    .update(`${SESSION_PREFIX}:${userId}:${role}`)
    .digest("hex");
  return `${userId}.${role}.${sig}`;
}

export function parseSessionToken(
  token: string | undefined,
): { userId: string; role: AppUserRole } | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [userId, roleRaw, sig] = parts;
  if (!userId || !sig) return null;
  if (!APP_USER_ROLES.includes(roleRaw as AppUserRole)) return null;
  const role = roleRaw as AppUserRole;
  const expected = createHmac("sha256", sessionSecret())
    .update(`${SESSION_PREFIX}:${userId}:${role}`)
    .digest("hex");
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length) return null;
    if (!timingSafeEqual(a, b)) return null;
    return { userId, role };
  } catch {
    return null;
  }
}

export function homePathForRole(role: AppUserRole): string {
  if (role === "pimpinan") return "/";
  if (role === "supervisor") return "/kontraktor";
  if (role === "admin") return "/modal";
  return "/produksi";
}

export function roleAllowsPath(role: AppUserRole, pathname: string): boolean {
  const path = pathname.split("?")[0] || "/";
  if (path === "/masuk") return true;

  if (role === "pimpinan") return true;

  if (role === "supervisor") {
    return path !== "/";
  }

  if (role === "admin") {
    return (
      path === "/modal" ||
      path.startsWith("/modal/") ||
      path === "/finance" ||
      path.startsWith("/finance/") ||
      path === "/dokumen" ||
      path.startsWith("/dokumen/") ||
      path === "/stok" ||
      path.startsWith("/stok/")
    );
  }

  // drafter
  return (
    path === "/produksi" ||
    path.startsWith("/produksi/") ||
    path === "/gambar-drafter" ||
    path.startsWith("/gambar-drafter/") ||
    path === "/jadwal-produksi" ||
    path.startsWith("/jadwal-produksi/") ||
    path.startsWith("/pekerjaan/")
  );
}

export type NavItem = { href: string; label: string };

export function navItemsForRole(role: AppUserRole): NavItem[] {
  const all: NavItem[] = [
    { href: "/", label: "Management" },
    { href: "/kontraktor", label: "Kontraktor" },
    { href: "/modal", label: "Modal" },
    { href: "/stok", label: "Stock Inventory" },
    { href: "/dokumen", label: "Dokumen" },
    { href: "/finance", label: "Finance" },
    { href: "/produksi", label: "Produksi" },
    { href: "/gambar-drafter", label: "Gambar Drafter" },
    { href: "/jadwal-produksi", label: "Jadwal Produksi" },
    { href: "/pengaturan/kop-invoice", label: "Kop Invoice" },
  ];
  return all.filter((item) => roleAllowsPath(role, item.href));
}

export function canSeeAuthor(role: AppUserRole): boolean {
  return role === "pimpinan" || role === "supervisor";
}

export function canDeleteAny(role: AppUserRole): boolean {
  return role === "pimpinan" || role === "supervisor";
}

export function canEditAny(role: AppUserRole): boolean {
  return role === "pimpinan" || role === "supervisor";
}

/**
 * Edit/hapus invoice yang sudah diinput (tanggal, nilai, dll).
 * Pimpinan + Asisten (supervisor/admin). Drafter tidak.
 */
export function canManageInvoice(role: AppUserRole): boolean {
  return (
    role === "pimpinan" || role === "supervisor" || role === "admin"
  );
}

/** Kelola stok bahan (master + mutasi). Sama akses invoice. */
export function canManageStok(role: AppUserRole): boolean {
  return canManageInvoice(role);
}

/**
 * Aktifkan mode wajib gudang (sekali pakai) — hanya Pimpinan & Asisten.
 * Admin/drafter tidak.
 */
export function canActivateStokWajibGudang(role: AppUserRole): boolean {
  return role === "pimpinan" || role === "supervisor";
}

export function localDateISO(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function canEditRecord(
  user: Pick<AppUser, "id" | "role">,
  record: { created_by?: string | null; created_at?: string | null },
): boolean {
  if (canEditAny(user.role)) return true;
  if (!record.created_by || record.created_by !== user.id) return false;
  if (!record.created_at) return false;
  return record.created_at.slice(0, 10) === localDateISO();
}

export function labelRole(role: AppUserRole): string {
  if (role === "pimpinan") return "Pimpinan";
  if (role === "supervisor") return "Asisten";
  if (role === "admin") return "Admin";
  return "Drafter";
}

export function auditInsertFields(userId: string) {
  return { created_by: userId, updated_by: userId };
}

export function auditUpdateFields(userId: string) {
  return { updated_by: userId };
}
