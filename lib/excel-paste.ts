/**
 * Parse satu kolom Excel (satu nilai per baris).
 * Kalau baris berisi tab/semicolon, ambil sel pertama saja.
 * Baris header umum (Nama, Qty, …) dibuang otomatis.
 */
export function parseExcelColumnPaste(text: string): string[] {
  const lines = String(text || "")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const values = lines.map((line) => {
    const cell = line.includes("\t")
      ? (line.split("\t")[0] ?? "")
      : line.includes(";")
        ? (line.split(";")[0] ?? "")
        : line;
    return cell.trim().replace(/^"|"$/g, "");
  });

  if (
    values.length > 1 &&
    /^(nama|nama bahan|barang|item|qty|jumlah|satuan|harga|harga acuan|unit|uraian|keterangan|ukuran|jenis|tanggal|stok|stok min|stok minimum|stok awal)$/i.test(
      values[0],
    )
  ) {
    return values.slice(1);
  }
  return values;
}

/** Harga/jumlah dari Excel ID → digit mentah */
export function parseHargaExcel(raw: string): string {
  const digits = String(raw || "").replace(/[^\d]/g, "");
  return digits.replace(/^0+(?=\d)/, "");
}

/** Normalisasi jenis mutasi dari teks Excel */
export function parseJenisMutasiExcel(
  raw: string,
): "masuk" | "keluar" | null {
  const t = String(raw || "")
    .trim()
    .toLowerCase();
  if (!t) return null;
  if (/^(masuk|in|\+|plus)$/.test(t)) return "masuk";
  if (/^(keluar|out|\-|minus)$/.test(t)) return "keluar";
  return null;
}

/**
 * Tanggal dari Excel: YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY.
 * Kosong → null (pakai default).
 */
export function parseTanggalExcel(raw: string): string | null {
  const t = String(raw || "").trim();
  if (!t) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = t.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (m) {
    const dd = m[1]!.padStart(2, "0");
    const mm = m[2]!.padStart(2, "0");
    const yyyy = m[3]!;
    return `${yyyy}-${mm}-${dd}`;
  }
  return null;
}

export function keyBahanNamaUkuran(nama: string, ukuran: string) {
  return `${nama.trim().toLowerCase()}||${ukuran.trim().toLowerCase()}`;
}
