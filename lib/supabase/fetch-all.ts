/**
 * Supabase/PostgREST membatasi satu respons maksimal 1000 baris.
 * Untuk tabel besar (biaya_bahan_pekerjaan, ongkos_tukang_pekerjaan) ambil
 * semua baris per halaman. Query HARUS punya .order() yang stabil (untuk bahan/ongkos: urutan input).
 */
const PAGE_SIZE = 1000;

type PageResult<T> = PromiseLike<{
  data: T[] | null;
  error: { message: string } | null;
}>;

export async function fetchAllRows<T>(
  page: (from: number, to: number) => PageResult<T>,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) return { data: all, error };
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < PAGE_SIZE) break;
  }
  return { data: all, error: null };
}
