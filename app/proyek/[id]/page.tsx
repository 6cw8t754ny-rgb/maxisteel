import { notFound } from "next/navigation";

import { AppShell } from "@/components/app-shell";
import { PenawaranListManager } from "@/components/penawaran/penawaran-list-manager";
import type { PembayaranPenawaran } from "@/lib/database.types";
import {
  statusArsipDariSelesai,
  tanggalBayarTerakhirDari,
} from "@/lib/arsip-proyek";
import {
  persentaseGabunganKeuanganPekerjaan,
  rataRataProgressPekerjaan,
  ringkasanKeuanganPenawaran,
} from "@/lib/penawaran";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ id: string }> };

export default async function ProyekPage({ params }: Props) {
  const { id } = await params;
  const supabase = createSupabaseServerClient();

  const { data: lokasi } = await supabase
    .from("lokasi")
    .select("id, alamat, kontraktor_id")
    .eq("id", id)
    .maybeSingle();

  if (!lokasi) notFound();

  const { data: kontraktor } = await supabase
    .from("kontraktor")
    .select("nama")
    .eq("id", lokasi.kontraktor_id)
    .maybeSingle();

  const { data: penawaran, error } = await supabase
    .from("penawaran")
    .select("*")
    .eq("lokasi_id", lokasi.id)
    .order("tanggal", { ascending: false })
    .order("created_at", { ascending: false });

  const rows = penawaran ?? [];
  const progressEntries = await Promise.all(
    rows.map(async (row) => {
      const [payRes, pkRes] = await Promise.all([
        supabase
          .from("pembayaran_penawaran")
          .select("jenis, jumlah, tanggal_bayar")
          .eq("penawaran_id", row.id),
        supabase.from("pekerjaan").select("persentase_total").eq("penawaran_id", row.id),
      ]);

      const pembayaran = (payRes.data ?? []) as Pick<
        PembayaranPenawaran,
        "jenis" | "jumlah" | "tanggal_bayar"
      >[];
      const ringkasan = ringkasanKeuanganPenawaran(
        row,
        pembayaran as PembayaranPenawaran[],
      );
      const pekerjaan = pkRes.data ?? [];
      const pctPekerjaan = rataRataProgressPekerjaan(pekerjaan);
      const pctGabungan = persentaseGabunganKeuanganPekerjaan(
        ringkasan.pctTotalBayar,
        pctPekerjaan,
      );
      const arsip = statusArsipDariSelesai({
        pctGabungan,
        pelunasanLunas: ringkasan.pelunasanLunas,
        tanggalBayarTerakhir: tanggalBayarTerakhirDari(pembayaran),
      });

      return [
        row.id,
        {
          pctDp: ringkasan.pctDp,
          pctCicilan: ringkasan.pctCicilan,
          pctPelunasan: ringkasan.pctPelunasan,
          pctTotalBayar: ringkasan.pctTotalBayar,
          pctPekerjaan,
          pctGabungan,
          itemCount: pekerjaan.length,
          pelunasanLunas: ringkasan.pelunasanLunas,
          diArsip: arsip.diArsip,
          arsipPada: arsip.arsipPada,
        },
      ] as const;
    }),
  );

  const progressMap = Object.fromEntries(progressEntries);

  return (
    <AppShell
      title="Penawaran Proyek"
      description="Kelola penawaran; tiap penawaran punya item pekerjaan. DP, invoice, dan surat jalan di Modal."
    >
      <PenawaranListManager
        lokasiId={lokasi.id}
        alamatProyek={lokasi.alamat}
        kontraktorNama={kontraktor?.nama ?? "Kontraktor"}
        kontraktorId={lokasi.kontraktor_id}
        initialList={rows}
        initialItemCount={Object.fromEntries(
          Object.entries(progressMap).map(([pid, snap]) => [pid, snap.itemCount]),
        )}
        initialProgress={progressMap}
        initialError={error?.message ?? null}
      />
    </AppShell>
  );
}
