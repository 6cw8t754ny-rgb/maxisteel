import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import {
  ModalProyekList,
  type ModalProyekRow,
} from "@/components/modal/modal-proyek-list";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ModalDashboardPage() {
  const supabase = createSupabaseServerClient();

  const [lokasiRes, kontraktorRes, penawaranRes, pekerjaanRes] =
    await Promise.all([
      supabase
        .from("lokasi")
        .select("id, alamat, kontraktor_id, created_at")
        .order("created_at", { ascending: false }),
      supabase.from("kontraktor").select("id, nama"),
      supabase.from("penawaran").select("id, lokasi_id"),
      supabase
        .from("pekerjaan")
        .select("id, lokasi_id, penawaran_id")
        .not("penawaran_id", "is", null),
    ]);

  const error =
    lokasiRes.error?.message ||
    kontraktorRes.error?.message ||
    penawaranRes.error?.message ||
    pekerjaanRes.error?.message ||
    null;

  const kontraktorMap = Object.fromEntries(
    (kontraktorRes.data ?? []).map((k) => [k.id, k.nama]),
  );

  const penawaranCount = new Map<string, number>();
  for (const p of penawaranRes.data ?? []) {
    penawaranCount.set(p.lokasi_id, (penawaranCount.get(p.lokasi_id) ?? 0) + 1);
  }

  const itemCount = new Map<string, number>();
  for (const pk of pekerjaanRes.data ?? []) {
    itemCount.set(pk.lokasi_id, (itemCount.get(pk.lokasi_id) ?? 0) + 1);
  }

  const rows: ModalProyekRow[] = (lokasiRes.data ?? [])
    .map((l) => ({
      lokasiId: l.id,
      alamat: l.alamat,
      kontraktorNama: kontraktorMap[l.kontraktor_id] ?? "—",
      penawaranCount: penawaranCount.get(l.id) ?? 0,
      itemCount: itemCount.get(l.id) ?? 0,
    }))
    .filter((r) => r.penawaranCount > 0 || r.itemCount > 0)
    .sort((a, b) =>
      a.kontraktorNama.localeCompare(b.kontraktorNama, "id") ||
      a.alamat.localeCompare(b.alamat, "id"),
    );

  return (
    <AppShell
      title="Modal"
      description="Bahan, ongkos, pembayaran, invoice & surat jalan per proyek. Hanya pemilik (sandi edit)."
    >
      <section className="rounded-2xl border bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-black">List proyek</h2>
        <p className="mt-1 text-sm text-slate-600">
          Pilih proyek untuk mengisi bahan/ongkos, pembayaran, invoice, dan
          surat jalan per penawaran. Progress produksi tetap di Produksi.
        </p>

        <div className="mt-6">
          {error ? (
            <p className="text-sm text-rose-700">{error}</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-slate-600">
              Belum ada proyek dengan penawaran.{" "}
              <Link href="/kontraktor" className="underline">
                Buat dari Kontraktor
              </Link>
              .
            </p>
          ) : (
            <ModalProyekList initialRows={rows} />
          )}
        </div>
      </section>
    </AppShell>
  );
}
