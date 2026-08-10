import { notFound } from "next/navigation";

import { AppShell } from "@/components/app-shell";
import { PenawaranDetailManager } from "@/components/penawaran/penawaran-detail-manager";
import { mergePekerjaanOpsi } from "@/lib/pekerjaan-opsi-store";
import { loadStagesForPekerjaan } from "@/lib/pekerjaan-stages";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ id: string; penawaranId: string }> };

export default async function PenawaranDetailPage({ params }: Props) {
  const { id, penawaranId } = await params;
  const supabase = createSupabaseServerClient();

  const { data: lokasi } = await supabase
    .from("lokasi")
    .select("id, alamat, kontraktor_id")
    .eq("id", id)
    .maybeSingle();

  if (!lokasi) notFound();

  const { data: penawaran } = await supabase
    .from("penawaran")
    .select("*")
    .eq("id", penawaranId)
    .maybeSingle();

  if (!penawaran || penawaran.lokasi_id !== lokasi.id) notFound();

  const { data: kontraktor } = await supabase
    .from("kontraktor")
    .select("nama")
    .eq("id", lokasi.kontraktor_id)
    .maybeSingle();

  const [pembayaranRes, invoiceRes, sjRes, pkRes] = await Promise.all([
    supabase
      .from("pembayaran_penawaran")
      .select("*")
      .eq("penawaran_id", penawaranId)
      .order("tanggal_bayar", { ascending: false }),
    supabase.from("invoice_penawaran").select("*").eq("penawaran_id", penawaranId),
    supabase
      .from("surat_jalan")
      .select("*")
      .eq("penawaran_id", penawaranId)
      .order("tanggal", { ascending: false }),
    supabase
      .from("pekerjaan")
      .select("*")
      .eq("penawaran_id", penawaranId)
      .order("created_at", { ascending: true }),
  ]);

  const suratJalanRows = sjRes.data ?? [];
  const suratJalan = await Promise.all(
    suratJalanRows.map(async (sj) => {
      const { data: items } = await supabase
        .from("surat_jalan_item")
        .select("*")
        .eq("surat_jalan_id", sj.id)
        .order("created_at", { ascending: true });
      return { ...sj, items: items ?? [] };
    }),
  );

  const pekerjaanList = (pkRes.data ?? []).map(mergePekerjaanOpsi);
  const stageEntries = await Promise.all(
    pekerjaanList.map(async (item) => [
      item.id,
      await loadStagesForPekerjaan(supabase, item.id, item.tipe),
    ] as const),
  );

  return (
    <AppShell
      title="Detail Penawaran"
      description="Item pekerjaan untuk penawaran ini. Pembayaran, invoice & surat jalan di Modal."
    >
      <PenawaranDetailManager
        lokasiId={lokasi.id}
        penawaranId={penawaran.id}
        alamatProyek={lokasi.alamat}
        kontraktorNama={kontraktor?.nama ?? "Kontraktor"}
        kontraktorId={lokasi.kontraktor_id}
        initialPenawaran={penawaran}
        initialPembayaran={pembayaranRes.data ?? []}
        initialInvoice={null}
        initialInvoices={(invoiceRes.data ?? []) as import("@/lib/database.types").InvoicePenawaran[]}
        initialSuratJalan={suratJalan}
        initialPekerjaan={pekerjaanList}
        initialStagesByPekerjaan={Object.fromEntries(stageEntries)}
      />
    </AppShell>
  );
}
