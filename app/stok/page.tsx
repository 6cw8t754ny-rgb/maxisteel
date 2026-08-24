import { AppShell } from "@/components/app-shell";
import { StokBahanPanel } from "@/components/stok/stok-bahan-panel";
import type { BahanMaster, StokMutasi } from "@/lib/database.types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function StokPage() {
  const supabase = createSupabaseServerClient();
  const [bRes, mRes] = await Promise.all([
    supabase.from("bahan_master").select("*").order("nama", { ascending: true }),
    supabase
      .from("stok_mutasi")
      .select("*")
      .order("tanggal", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  const missing =
    (bRes.error?.message || "").toLowerCase().includes("does not exist") ||
    (bRes.error?.message || "").toLowerCase().includes("schema cache") ||
    (mRes.error?.message || "").toLowerCase().includes("does not exist");

  const err =
    !missing && (bRes.error?.message || mRes.error?.message || null);

  return (
    <AppShell
      title="Stock Inventory"
      description="Nilai stok FIFO dari harga beli aktual tiap PO. Isi harga satuan tiap baris PO."
    >
      {missing ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-black">
          Tabel stok belum ada. Jalankan migrasi{" "}
          <code className="rounded bg-white px-1">scripts/apply-stok-bahan.mjs</code>{" "}
          dulu.
        </p>
      ) : null}
      {err ? (
        <p className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-black">
          {err}
        </p>
      ) : null}
      {!missing ? (
        <StokBahanPanel
          initialBahan={(bRes.data ?? []) as BahanMaster[]}
          initialMutasi={(mRes.data ?? []) as StokMutasi[]}
        />
      ) : null}
    </AppShell>
  );
}
