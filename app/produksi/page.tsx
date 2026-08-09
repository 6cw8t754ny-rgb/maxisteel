import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import {
  ProduksiList,
  type ProduksiListRow,
} from "@/components/produksi/produksi-list";
import { rataRataProgressPekerjaan } from "@/lib/penawaran";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function isMissingColumnError(message: string) {
  const m = message.toLowerCase();
  return (
    m.includes("produksi_disembunyikan") ||
    m.includes("does not exist") ||
    m.includes("schema cache")
  );
}

export default async function ProduksiDashboardPage() {
  const supabase = createSupabaseServerClient();

  const [lokasiRes, kontraktorRes] = await Promise.all([
    supabase.from("lokasi").select("id, alamat, kontraktor_id"),
    supabase.from("kontraktor").select("id, nama"),
  ]);

  /** Urutan: penawaran yang terbit lebih dulu di atas (tanggal naik). */
  type PenawaranRow = {
    id: string;
    lokasi_id: string;
    nomor: string;
    nama: string;
    tanggal: string;
    created_at: string;
    produksi_disembunyikan?: boolean;
  };

  let penawaranRows: PenawaranRow[] = [];
  let penawaranError: string | null = null;

  const withFlag = await supabase
    .from("penawaran")
    .select(
      "id, lokasi_id, nomor, nama, tanggal, created_at, produksi_disembunyikan",
    )
    .eq("produksi_disembunyikan", false)
    .order("tanggal", { ascending: true })
    .order("created_at", { ascending: true });

  if (withFlag.error && isMissingColumnError(withFlag.error.message)) {
    const fallback = await supabase
      .from("penawaran")
      .select("id, lokasi_id, nomor, nama, tanggal, created_at")
      .order("tanggal", { ascending: true })
      .order("created_at", { ascending: true });
    if (fallback.error) penawaranError = fallback.error.message;
    else penawaranRows = fallback.data ?? [];
  } else if (withFlag.error) {
    penawaranError = withFlag.error.message;
  } else {
    penawaranRows = withFlag.data ?? [];
  }

  const lokasiMap = Object.fromEntries(
    (lokasiRes.data ?? []).map((l) => [l.id, l]),
  );
  const kontraktorMap = Object.fromEntries(
    (kontraktorRes.data ?? []).map((k) => [k.id, k.nama]),
  );

  const rows: ProduksiListRow[] = [];

  for (const p of penawaranRows) {
    const lokasi = lokasiMap[p.lokasi_id];
    const kontraktorId = lokasi?.kontraktor_id ?? "";

    const { data: pekerjaan } = await supabase
      .from("pekerjaan")
      .select("id, persentase_total")
      .eq("penawaran_id", p.id);

    const list = pekerjaan ?? [];
    rows.push({
      penawaranId: p.id,
      nomor: p.nomor,
      nama: p.nama,
      lokasiId: p.lokasi_id,
      alamat: lokasi?.alamat ?? "—",
      kontraktorNama: kontraktorMap[kontraktorId] ?? "—",
      itemCount: list.length,
      progress: rataRataProgressPekerjaan(list),
    });
  }

  return (
    <AppShell
      title="Produksi"
      description="List diurutkan dari penawaran yang terbit lebih dulu. Yang sudah 100% bisa dihapus dari Produksi saja (data penawaran tetap ada)."
    >
      <section className="rounded-2xl border bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-black">List pekerjaan</h2>
        <p className="mt-1 text-sm text-slate-600">
          Urutan: tanggal terbit penawaran (awal bulan di atas). Hapus dari
          Produksi hanya setelah progress 100% — pekerjaan berikutnya naik ke
          atas.
        </p>

        <div className="mt-6">
          {penawaranError ? (
            <p className="text-sm text-rose-700">{penawaranError}</p>
          ) : rows.length === 0 && penawaranRows.length === 0 ? (
            <p className="text-sm text-slate-600">
              Belum ada penawaran.{" "}
              <Link href="/kontraktor" className="underline">
                Buat dari kontraktor / proyek
              </Link>
              .
            </p>
          ) : (
            <ProduksiList initialRows={rows} />
          )}
        </div>
      </section>
    </AppShell>
  );
}
