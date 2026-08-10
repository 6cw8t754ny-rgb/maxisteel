import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import {
  GambarDrafterList,
  type GambarDrafterRow,
} from "@/components/gambar-drafter/gambar-drafter-list";
import type { StatusTahap } from "@/lib/workflow";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function GambarDrafterPage() {
  const supabase = createSupabaseServerClient();

  const [pekerjaanRes, lokasiRes, kontraktorRes, gambarRes] = await Promise.all([
    supabase
      .from("pekerjaan")
      .select("id, nama, tipe, lokasi_id, penawaran_id, created_at")
      .eq("tipe", "jasa_bahan")
      .order("created_at", { ascending: true }),
    supabase.from("lokasi").select("id, alamat, kontraktor_id"),
    supabase.from("kontraktor").select("id, nama"),
    supabase
      .from("gambar_kerja")
      .select("id, pekerjaan_id, status, file_referensi"),
  ]);

  const error =
    pekerjaanRes.error?.message ||
    lokasiRes.error?.message ||
    kontraktorRes.error?.message ||
    gambarRes.error?.message ||
    null;

  const lokasiMap = Object.fromEntries(
    (lokasiRes.data ?? []).map((l) => [l.id, l]),
  );
  const kontraktorMap = Object.fromEntries(
    (kontraktorRes.data ?? []).map((k) => [k.id, k.nama]),
  );
  const gambarByPekerjaan = new Map(
    (gambarRes.data ?? []).map((g) => [g.pekerjaan_id, g]),
  );

  const rows: GambarDrafterRow[] = [];
  for (const pk of pekerjaanRes.data ?? []) {
    if (!pk.penawaran_id) continue;
    const lokasi = lokasiMap[pk.lokasi_id];
    const gambar = gambarByPekerjaan.get(pk.id);
    const kontraktorId = lokasi?.kontraktor_id ?? "";
    rows.push({
      pekerjaanId: pk.id,
      pekerjaanNama: pk.nama,
      createdAt: pk.created_at,
      lokasiId: pk.lokasi_id,
      alamat: lokasi?.alamat ?? "—",
      kontraktorId,
      kontraktorNama: kontraktorMap[kontraktorId] ?? "—",
      gambarKerjaId: gambar?.id ?? null,
      status: (gambar?.status ?? "menunggu") as StatusTahap,
      fileReferensi: gambar?.file_referensi ?? null,
    });
  }

  // Pastikan FIFO by created_at (query sudah order, tapi jaga)
  rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const kontraktorOptions = Array.from(
    new Map(
      rows.map((r) => [r.kontraktorId, r.kontraktorNama] as const),
    ).entries(),
  )
    .filter(([id]) => Boolean(id))
    .map(([id, nama]) => ({ id, nama }))
    .sort((a, b) => a.nama.localeCompare(b.nama, "id"));

  return (
    <AppShell
      title="Gambar Drafter"
      description="Satu-satunya tempat ubah status Gambar Kerja. Status di Produksi dan antrian Jadwal mengikuti dari sini."
    >
      <section className="rounded-2xl border bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-black">Antrian gambar</h2>
        <p className="mt-1 text-sm text-slate-600">
          Update di sini: status gambar + upload file. Jangan ubah Gambar Kerja
          di List Produksi (sudah terkunci).
        </p>

        <div className="mt-6">
          {error ? (
            <p className="text-sm text-rose-700">{error}</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-slate-600">
              Belum ada item jasa + bahan.{" "}
              <Link href="/produksi" className="underline">
                Tambah dari Produksi
              </Link>
              .
            </p>
          ) : (
            <GambarDrafterList
              initialRows={rows}
              kontraktorOptions={kontraktorOptions}
            />
          )}
        </div>
      </section>
    </AppShell>
  );
}
