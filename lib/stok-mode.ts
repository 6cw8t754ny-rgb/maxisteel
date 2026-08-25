import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, PengaturanSistem } from "@/lib/database.types";

type Client = SupabaseClient<Database>;

export type StatusStokWajibGudang = {
  aktif: boolean;
  aktifPada: string | null;
  aktifOleh: string | null;
};

export function statusDariPengaturan(
  row: Pick<
    PengaturanSistem,
    "stok_wajib_gudang" | "stok_wajib_gudang_at" | "stok_wajib_gudang_by"
  > | null,
): StatusStokWajibGudang {
  if (!row) {
    return { aktif: false, aktifPada: null, aktifOleh: null };
  }
  return {
    aktif: Boolean(row.stok_wajib_gudang),
    aktifPada: row.stok_wajib_gudang_at,
    aktifOleh: row.stok_wajib_gudang_by,
  };
}

export async function loadStokWajibGudang(
  client: Client,
): Promise<StatusStokWajibGudang> {
  const { data, error } = await client
    .from("pengaturan_sistem")
    .select("stok_wajib_gudang, stok_wajib_gudang_at, stok_wajib_gudang_by")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return statusDariPengaturan(
    data as Pick<
      PengaturanSistem,
      "stok_wajib_gudang" | "stok_wajib_gudang_at" | "stok_wajib_gudang_by"
    > | null,
  );
}

/**
 * Aktifkan mode wajib gudang sekali saja.
 * Gagal jika sudah aktif (tidak bisa diulang / dibatalkan dari UI).
 */
export async function aktifkanStokWajibGudang(
  client: Client,
  userId: string,
): Promise<
  | { ok: true; status: StatusStokWajibGudang }
  | { ok: false; error: string }
> {
  const current = await loadStokWajibGudang(client);
  if (current.aktif) {
    return {
      ok: false,
      error: "Mode wajib gudang sudah aktif dan tidak bisa diulang.",
    };
  }

  const now = new Date().toISOString();
  const { data, error } = await client
    .from("pengaturan_sistem")
    .update({
      stok_wajib_gudang: true,
      stok_wajib_gudang_at: now,
      stok_wajib_gudang_by: userId,
      updated_at: now,
    })
    .eq("id", 1)
    .eq("stok_wajib_gudang", false)
    .select("stok_wajib_gudang, stok_wajib_gudang_at, stok_wajib_gudang_by")
    .maybeSingle();

  if (error) return { ok: false, error: error.message };
  if (!data) {
    return {
      ok: false,
      error: "Mode wajib gudang sudah aktif (race) — tidak diubah ulang.",
    };
  }

  return {
    ok: true,
    status: statusDariPengaturan(
      data as Pick<
        PengaturanSistem,
        "stok_wajib_gudang" | "stok_wajib_gudang_at" | "stok_wajib_gudang_by"
      >,
    ),
  };
}
