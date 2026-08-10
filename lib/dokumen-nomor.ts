import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

export type DokumenNomorPrefix = "INV" | "SJ" | "PO";

type Client = SupabaseClient<Database>;

/** Prefiks bulan: INV2608 / SJ2608 dari tanggal YYYY-MM-DD. */
export function dokumenNomorBulan(
  prefix: DokumenNomorPrefix,
  tanggalISO: string,
): string {
  const m = /^(\d{4})-(\d{2})/.exec(tanggalISO.trim());
  if (!m) {
    const d = new Date();
    const yy = String(d.getFullYear()).slice(-2);
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    return `${prefix}${yy}${mm}`;
  }
  return `${prefix}${m[1].slice(-2)}${m[2]}`;
}

/** INV2608001 dari prefiks bulan + urutan 1..999 */
export function formatDokumenNomor(bulanPrefix: string, seq: number): string {
  const n = Math.max(1, Math.min(999, Math.trunc(seq)));
  return `${bulanPrefix}${String(n).padStart(3, "0")}`;
}

/** Ambil urutan berikutnya dari daftar nomor yang sudah ada di bulan yang sama. */
export function nextSeqFromNomors(
  nomors: string[],
  bulanPrefix: string,
): number {
  let max = 0;
  const re = new RegExp(`^${bulanPrefix}(\\d{3})$`);
  for (const raw of nomors) {
    const match = re.exec(String(raw).trim());
    if (!match) continue;
    const n = Number(match[1]);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max + 1;
}

async function fetchNomorsForBulan(
  supabase: Client,
  table: "invoice_penawaran" | "surat_jalan" | "po_bahan",
  bulanPrefix: string,
): Promise<string[]> {
  const { data, error } = await supabase
    .from(table)
    .select("nomor")
    .like("nomor", `${bulanPrefix}%`);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => row.nomor);
}

/** Nomor invoice berikutnya: INV + YY + MM + 001… */
export async function nextInvoiceNomor(
  supabase: Client,
  tanggalISO: string,
): Promise<string> {
  const bulan = dokumenNomorBulan("INV", tanggalISO);
  const nomors = await fetchNomorsForBulan(supabase, "invoice_penawaran", bulan);
  return formatDokumenNomor(bulan, nextSeqFromNomors(nomors, bulan));
}

/** Nomor surat jalan berikutnya: SJ + YY + MM + 001… */
export async function nextSuratJalanNomor(
  supabase: Client,
  tanggalISO: string,
): Promise<string> {
  const bulan = dokumenNomorBulan("SJ", tanggalISO);
  const nomors = await fetchNomorsForBulan(supabase, "surat_jalan", bulan);
  return formatDokumenNomor(bulan, nextSeqFromNomors(nomors, bulan));
}

/** Nomor PO Bahan berikutnya: PO + YY + MM + 001… */
export async function nextPoBahanNomor(
  supabase: Client,
  tanggalISO: string,
): Promise<string> {
  const bulan = dokumenNomorBulan("PO", tanggalISO);
  const nomors = await fetchNomorsForBulan(supabase, "po_bahan", bulan);
  return formatDokumenNomor(bulan, nextSeqFromNomors(nomors, bulan));
}
