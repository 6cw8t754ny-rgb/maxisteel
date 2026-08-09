import { AppShell } from "@/components/app-shell";
import { OwnerDashboardFinance } from "@/components/dashboard/owner-dashboard-finance";
import type {
  BiayaBahanPekerjaan,
  OngkosTukangPekerjaan,
} from "@/lib/database.types";
import { uangPribadiTerpakai } from "@/lib/finance";
import {
  groupByPekerjaanId,
  hitungModalItem,
  sumModalAktual,
  sumModalEstimasi,
} from "@/lib/modal";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type LokasiModalRow = {
  id: string;
  alamat: string;
  kontraktorId: string;
  kontraktorNama: string;
  modalEstimasi: number;
  modalAktual: number;
};

function isMissingRelationError(message: string) {
  const lower = message.toLowerCase();
  return (
    lower.includes("does not exist") ||
    lower.includes("could not find the table") ||
    lower.includes("schema cache")
  );
}

export default async function DashboardPage() {
  const supabase = createSupabaseServerClient();
  const [
    kontraktorCount,
    lokasiRes,
    kontraktorRes,
    pekerjaanCount,
    pembayaranRes,
  ] = await Promise.all([
    supabase.from("kontraktor").select("id", { count: "exact", head: true }),
    supabase
      .from("lokasi")
      .select("id, alamat, kontraktor_id")
      .order("created_at", { ascending: false }),
    supabase.from("kontraktor").select("id, nama"),
    supabase.from("pekerjaan").select("id", { count: "exact", head: true }),
    supabase.from("pembayaran_penawaran").select("jumlah"),
  ]);

  const lokasiRows = lokasiRes.data ?? [];
  const kontraktorMap = Object.fromEntries(
    (kontraktorRes.data ?? []).map((k) => [k.id, k.nama]),
  );

  const uangMasuk = (pembayaranRes.data ?? []).reduce(
    (acc, row) => acc + Number(row.jumlah || 0),
    0,
  );

  const modalRows: LokasiModalRow[] = [];

  for (const lokasi of lokasiRows) {
    const { data: penawaranRows } = await supabase
      .from("penawaran")
      .select("id")
      .eq("lokasi_id", lokasi.id);
    const penawaranIds = (penawaranRows ?? []).map((p) => p.id);

    let modalEstimasi = 0;
    let modalAktual = 0;

    if (penawaranIds.length > 0) {
      const { data: pekerjaanRows } = await supabase
        .from("pekerjaan")
        .select("id")
        .in("penawaran_id", penawaranIds);
      const pekerjaanIds = (pekerjaanRows ?? []).map((p) => p.id);

      if (pekerjaanIds.length > 0) {
        const [bahanRes, ongkosRes] = await Promise.all([
          supabase
            .from("biaya_bahan_pekerjaan")
            .select("pekerjaan_id, qty, harga_rencana, harga_beli, status")
            .in("pekerjaan_id", pekerjaanIds),
          supabase
            .from("ongkos_tukang_pekerjaan")
            .select("pekerjaan_id, jumlah, status")
            .in("pekerjaan_id", pekerjaanIds),
        ]);

        const bahanOk =
          !bahanRes.error || isMissingRelationError(bahanRes.error.message);
        const ongkosOk =
          !ongkosRes.error || isMissingRelationError(ongkosRes.error.message);

        if (bahanOk && ongkosOk) {
          const bahanBy = groupByPekerjaanId(
            (bahanRes.data ?? []) as Pick<
              BiayaBahanPekerjaan,
              "pekerjaan_id" | "qty" | "harga_rencana" | "harga_beli" | "status"
            >[],
          );
          const ongkosBy = groupByPekerjaanId(
            (ongkosRes.data ?? []) as Pick<
              OngkosTukangPekerjaan,
              "pekerjaan_id" | "jumlah" | "status"
            >[],
          );
          const items = pekerjaanIds.map((id) =>
            hitungModalItem(bahanBy[id] ?? [], ongkosBy[id] ?? []),
          );
          modalEstimasi = sumModalEstimasi(items);
          modalAktual = sumModalAktual(items);
        }
      }
    }

    modalRows.push({
      id: lokasi.id,
      alamat: lokasi.alamat,
      kontraktorId: lokasi.kontraktor_id,
      kontraktorNama: kontraktorMap[lokasi.kontraktor_id] ?? "—",
      modalEstimasi,
      modalAktual,
    });
  }

  const totalEstimasi = modalRows.reduce((acc, row) => acc + row.modalEstimasi, 0);
  const totalAktual = modalRows.reduce((acc, row) => acc + row.modalAktual, 0);
  const totalSelisih = totalAktual - totalEstimasi;
  const uangKeluar = totalAktual;
  const pribadiTerpakai = uangPribadiTerpakai(uangKeluar, uangMasuk);

  return (
    <AppShell
      title="Dashboard"
      description="Ringkasan proyek MaxiSteel — kontrak, lokasi, kas, dan modal."
    >
      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        <StatCard label="Kontraktor" value={kontraktorCount.count ?? 0} />
        <StatCard label="Lokasi Proyek" value={lokasiRows.length} />
        <StatCard label="Pekerjaan" value={pekerjaanCount.count ?? 0} />
      </div>

      <OwnerDashboardFinance
        uangMasuk={uangMasuk}
        uangKeluar={uangKeluar}
        pribadiTerpakai={pribadiTerpakai}
        totalEstimasi={totalEstimasi}
        totalAktual={totalAktual}
        totalSelisih={totalSelisih}
        modalRows={modalRows}
      />
    </AppShell>
  );
}

function StatCard({
  label,
  value,
  valueClassName,
}: {
  label: string;
  value: string | number;
  valueClassName?: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
      <p className="text-sm text-black">{label}</p>
      <p
        className={`mt-2 text-2xl font-semibold tabular-nums text-black sm:text-3xl ${valueClassName ?? ""}`}
      >
        {value}
      </p>
    </div>
  );
}
