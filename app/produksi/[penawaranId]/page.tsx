import Link from "next/link";
import { notFound } from "next/navigation";

import { AppShell } from "@/components/app-shell";
import { PekerjaanListManager } from "@/components/pekerjaan/pekerjaan-list-manager";
import { mergePekerjaanOpsi } from "@/lib/pekerjaan-opsi-store";
import { loadStagesForPekerjaan } from "@/lib/pekerjaan-stages";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ penawaranId: string }> };

export default async function ProduksiPenawaranPage({ params }: Props) {
  const { penawaranId } = await params;
  const supabase = createSupabaseServerClient();

  const { data: penawaran } = await supabase
    .from("penawaran")
    .select("*")
    .eq("id", penawaranId)
    .maybeSingle();

  if (!penawaran) notFound();

  const { data: lokasi } = await supabase
    .from("lokasi")
    .select("id, alamat, kontraktor_id")
    .eq("id", penawaran.lokasi_id)
    .maybeSingle();

  if (!lokasi) notFound();

  const [{ data: kontraktor }, pembayaranRes, invoiceRes, pkRes] =
    await Promise.all([
      supabase
        .from("kontraktor")
        .select("nama")
        .eq("id", lokasi.kontraktor_id)
        .maybeSingle(),
      supabase
        .from("pembayaran_penawaran")
        .select("*")
        .eq("penawaran_id", penawaranId),
      supabase
        .from("invoice_penawaran")
        .select("*")
        .eq("penawaran_id", penawaranId)
        .maybeSingle(),
      supabase
        .from("pekerjaan")
        .select("*")
        .eq("penawaran_id", penawaranId)
        .order("created_at", { ascending: true }),
    ]);

  const pekerjaanList = (pkRes.data ?? []).map(mergePekerjaanOpsi);
  const stageEntries = await Promise.all(
    pekerjaanList.map(
      async (item) =>
        [item.id, await loadStagesForPekerjaan(supabase, item.id, item.tipe)] as const,
    ),
  );

  return (
    <AppShell
      title="Produksi · List pekerjaan"
      description={`${kontraktor?.nama ?? "Kontraktor"} / ${lokasi.alamat} / ${penawaran.nama || penawaran.nomor} — isi detail progress (item dari Penawaran)`}
    >
      <div className="mb-4 flex flex-wrap gap-3 text-sm">
        <Link href="/produksi" className="text-black underline">
          ← Semua produksi
        </Link>
        <Link
          href={`/proyek/${lokasi.id}/penawaran/${penawaran.id}`}
          className="text-black underline"
        >
          Lihat penawaran (keuangan)
        </Link>
        <Link href="/gambar-drafter" className="text-black underline">
          Gambar Drafter
        </Link>
        <Link href="/jadwal-produksi" className="text-black underline">
          Jadwal Produksi
        </Link>
      </div>

      <PekerjaanListManager
        lokasiId={lokasi.id}
        penawaranId={penawaran.id}
        alamatProyek={lokasi.alamat}
        kontraktorNama={kontraktor?.nama ?? "Kontraktor"}
        kontraktorId={lokasi.kontraktor_id}
        variant="produksi"
        initialPekerjaan={pekerjaanList}
        initialStagesByPekerjaan={Object.fromEntries(stageEntries)}
        initialPenawaranFinance={{
          penawaran,
          pembayaran: pembayaranRes.data ?? [],
          invoice: invoiceRes.data ?? null,
        }}
      />
    </AppShell>
  );
}
