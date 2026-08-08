import Link from "next/link";
import { notFound } from "next/navigation";

import { AppShell } from "@/components/app-shell";
import { LokasiManager } from "@/components/lokasi/lokasi-manager";
import type { PembayaranPenawaran, Penawaran } from "@/lib/database.types";
import {
  persentaseGabunganKeuanganPekerjaan,
  rataRataPersentase,
  rataRataProgressPekerjaan,
  ringkasanKeuanganPenawaran,
} from "@/lib/penawaran";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ id: string }> };

export default async function KontraktorDetailPage({ params }: Props) {
  const { id } = await params;
  const supabase = createSupabaseServerClient();
  const { data: kontraktor } = await supabase
    .from("kontraktor")
    .select("id, nama")
    .eq("id", id)
    .maybeSingle();

  if (!kontraktor) notFound();

  const { data: lokasi, error } = await supabase
    .from("lokasi")
    .select("*")
    .eq("kontraktor_id", kontraktor.id)
    .order("created_at", { ascending: false });

  const rows = lokasi ?? [];
  const progressEntries = await Promise.all(
    rows.map(async (lokasiRow) => {
      const { data: penawaranRows } = await supabase
        .from("penawaran")
        .select("*")
        .eq("lokasi_id", lokasiRow.id);

      const list = (penawaranRows ?? []) as Penawaran[];
      if (list.length === 0) return [lokasiRow.id, 0] as const;

      const gabunganList = await Promise.all(
        list.map(async (pn) => {
          const [payRes, pkRes] = await Promise.all([
            supabase
              .from("pembayaran_penawaran")
              .select("jenis, jumlah")
              .eq("penawaran_id", pn.id),
            supabase.from("pekerjaan").select("persentase_total").eq("penawaran_id", pn.id),
          ]);

          const pembayaran = (payRes.data ?? []) as Pick<PembayaranPenawaran, "jenis" | "jumlah">[];
          const ringkasan = ringkasanKeuanganPenawaran(pn, pembayaran as PembayaranPenawaran[]);
          const pctPekerjaan = rataRataProgressPekerjaan(pkRes.data ?? []);
          return persentaseGabunganKeuanganPekerjaan(ringkasan.pctTotalBayar, pctPekerjaan);
        }),
      );

      return [lokasiRow.id, rataRataPersentase(gabunganList)] as const;
    }),
  );

  return (
    <AppShell
      title={`Alamat Proyek — ${kontraktor.nama}`}
      description="Tambahkan beberapa alamat proyek untuk kontraktor ini."
    >
      <Link href="/kontraktor" className="mb-6 inline-block text-sm text-black hover:underline">
        ← Kembali ke daftar kontraktor
      </Link>
      <LokasiManager
        kontraktorId={kontraktor.id}
        kontraktorNama={kontraktor.nama}
        initialRows={rows}
        initialProgress={Object.fromEntries(progressEntries)}
        initialError={error?.message ?? null}
      />
    </AppShell>
  );
}
