function normalizeNbsp(value: string) {
  return value.replace(/\u00a0/g, " ");
}

export function formatCurrency(value: number) {
  return normalizeNbsp(
    new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(value),
  );
}

/** Format angka ribuan dengan titik, mis. 1000000 → "1.000.000" */
export function formatNumberId(value: number | string | null | undefined): string {
  if (value === "" || value === null || value === undefined) return "";
  const n = typeof value === "number" ? value : parseNumberId(String(value));
  if (!Number.isFinite(n)) return "";
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(n);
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
  const date = m
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}
