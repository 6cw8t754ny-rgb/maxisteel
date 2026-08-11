/**
 * Format Rupiah yang stabil di SSR + browser.
 * Hindari `style: "currency"` — ICU Node vs browser bisa beda
 * (`Rp 100.000.000` vs `Rp100.000.000`) dan memicu hydration mismatch.
 */
export function formatCurrency(value: number) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "Rp 0";
  return `Rp ${formatNumberId(n)}`;
}

/** Format angka ribuan dengan titik, mis. 1000000 → "1.000.000" */
export function formatNumberId(value: number | string | null | undefined): string {
  if (value === "" || value === null || value === undefined) return "";
  const n = typeof value === "number" ? value : parseNumberId(String(value));
  if (!Number.isFinite(n)) return "";
  const abs = Math.abs(Math.trunc(n));
  const grouped = abs
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return n < 0 ? `-${grouped}` : grouped;
}

/** Parse "1.000.000" / "1000000" / "Rp 1.000.000" → number */
export function parseNumberId(value: string): number {
  const cleaned = value.replace(/[^\d]/g, "");
  if (!cleaned) return 0;
  return Number(cleaned);
}

/** Tanggal hari ini (kalender lokal) sebagai YYYY-MM-DD. */
export function todayLocalISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Format tanggal untuk tampilan.
 * String `YYYY-MM-DD` di-parse sebagai tanggal kalender (bukan UTC midnight)
 * agar SSR dan browser tidak beda hari (hydration mismatch).
 */
export function formatDate(value: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const d = String(date.getDate()).padStart(2, "0");
  const mo = String(date.getMonth() + 1).padStart(2, "0");
  const y = date.getFullYear();
  return `${d}/${mo}/${y}`;
}
