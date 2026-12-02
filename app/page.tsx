import { AppShell } from "@/components/app-shell";
import {
  OwnerDashboardFinance,
  type DashboardRekapPenawaran,
} from "@/components/dashboard/owner-dashboard-finance";
import type {
  BiayaBahanPekerjaan,
  InvoicePenawaran,
  OngkosTukangPekerjaan,
  PembayaranPenawaran,
} from "@/lib/database.types";
import {
  hariTerlambat,
  invoicePelunasanSudahKeluar,
  isLewatJatuhTempo,
  jatuhTempoDariInvoice,
  pilihInvoicePelunasan,
  rekapOmsetPerBulan,
  rekapOmsetPerTahun,
  rekapPiutangPerKontraktor,
  totalTalangan,
} from "@/lib/finance";
import { todayLocalISO } from "@/lib/format";
import { groupByPekerjaanId, hitungModalItem } from "@/lib/modal";
import { ringkasanKeuanganPenawaran } from "@/lib/penawaran";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

export const dynamic = "force-dynamic";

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
  const today = todayLocalISO();
  const [
    kontraktorCount,
    lokasiRes,
    kontraktorRes,
    pekerjaanCount,
    penawaranRes,
    pembayaranRes,
    invoiceRes,
  ] = await Promise.all([
    supabase.from("kontraktor").select("id", { count: "exact", head: true }),
    supabase
      .from("lokasi")
      .select("id, alamat, kontraktor_id")
      .order("created_at", { ascending: false }),
    supabase.from("kontraktor").select("id, nama"),
    supabase.from("pekerjaan").select("id", { count: "exact", head: true }),
    supabase
      .from("penawaran")
      .select("id, lokasi_id, nomor, nama, nilai_total, tanggal")
      .order("tanggal", { ascending: false }),
    supabase.from("pembayaran_penawaran").select("*"),
    supabase.from("invoice_penawaran").select("*"),
  ]);

  const lokasiRows = lokasiRes.data ?? [];
  const lokasiMap = Object.fromEntries(lokasiRows.map((l) => [l.id, l]));
  const kontraktorMap = Object.fromEntries(
    (kontraktorRes.data ?? []).map((k) => [k.id, k.nama]),
  );

  const pembayaranByPenawaran = new Map<string, PembayaranPenawaran[]>();
  for (const row of (pembayaranRes.data ?? []) as PembayaranPenawaran[]) {
    const list = pembayaranByPenawaran.get(row.penawaran_id) ?? [];
    list.push(row);
    pembayaranByPenawaran.set(row.penawaran_id, list);
  }

  /** Invoice terbit per penawaran (paling baru jika lebih dari satu). */
  const invoicesByPenawaran = new Map<string, InvoicePenawaran[]>();
  for (const row of (invoiceRes.data ?? []) as InvoicePenawaran[]) {
    const list = invoicesByPenawaran.get(row.penawaran_id) ?? [];
    list.push(row);
    invoicesByPenawaran.set(row.penawaran_id, list);
  }

  const penawaranList = penawaranRes.data ?? [];
  const penawaranIds = penawaranList.map((p) => p.id);
  const modalByPenawaran = new Map<
    string,
    { modalRAB: number; modalAktual: number }
  >();

  if (penawaranIds.length > 0) {
    const { data: pekerjaanRows } = await supabase
      .from("pekerjaan")
      .select("id, penawaran_id")
      .in("penawaran_id", penawaranIds);

    const pekerjaanList = pekerjaanRows ?? [];
    const pekerjaanIds = pekerjaanList.map((p) => p.id);
    const penawaranOfPekerjaan = Object.fromEntries(
      pekerjaanList.map((p) => [p.id, p.penawaran_id as string]),
    );

    if (pekerjaanIds.length > 0) {
      const [bahanRes, ongkosRes] = await Promise.all([
        fetchAllRows((a, b) =>
          supabase
            .from("biaya_bahan_pekerjaan")
            .select("pekerjaan_id, qty, harga_rencana, harga_beli, status")
            .in("pekerjaan_id", pekerjaanIds)
            .order("urutan")
            .range(a, b),
        ),
        fetchAllRows((a, b) =>
          supabase
            .from("ongkos_tukang_pekerjaan")
            .select("pekerjaan_id, jumlah, status")
            .in("pekerjaan_id", pekerjaanIds)
            .order("urutan")
            .range(a, b),
        ),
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

        for (const pid of pekerjaanIds) {
          const penawaranId = penawaranOfPekerjaan[pid];
          if (!penawaranId) continue;
          const item = hitungModalItem(bahanBy[pid] ?? [], ongkosBy[pid] ?? []);
          const prev = modalByPenawaran.get(penawaranId) ?? {
            modalRAB: 0,
            modalAktual: 0,
          };
          modalByPenawaran.set(penawaranId, {
            modalRAB: prev.modalRAB + item.modal_estimasi,
            modalAktual: prev.modalAktual + item.modal_aktual,
          });
        }
      }
    }
  }

  const rekapPenawaran: DashboardRekapPenawaran[] = penawaranList
    .map((p) => {
      const lokasi = lokasiMap[p.lokasi_id];
      const kontraktorId = lokasi?.kontraktor_id ?? "";
      const pembayaran = pembayaranByPenawaran.get(p.id) ?? [];
      const ringkas = ringkasanKeuanganPenawaran(
        { nilai_total: Number(p.nilai_total) },
        pembayaran,
      );
      const modal = modalByPenawaran.get(p.id) ?? {
        modalRAB: 0,
        modalAktual: 0,
      };
      const invoice = pilihInvoicePelunasan(
        invoicesByPenawaran.get(p.id) ?? [],
      );
      const invoicePelunasanKeluar = invoicePelunasanSudahKeluar(invoice);
      const jatuhTempo = invoicePelunasanKeluar
        ? jatuhTempoDariInvoice(invoice!.tanggal)
        : null;
      const terlambat =
        Boolean(jatuhTempo) &&
        ringkas.sisaTagihan > 0 &&
        isLewatJatuhTempo(jatuhTempo!, today);

      return {
        penawaranId: p.id,
        lokasiId: p.lokasi_id,
        nomor: p.nomor,
        nama: p.nama,
        tanggal: p.tanggal,
        alamat: lokasi?.alamat ?? "—",
        kontraktorId,
        kontraktorNama: kontraktorMap[kontraktorId] ?? "—",
        nilaiTotal: ringkas.nilaiTotal,
        terbayar: ringkas.totalTerbayar,
        sisa: ringkas.sisaTagihan,
        modalAktual: modal.modalAktual,
        modalRab: modal.modalRAB,
        margin: ringkas.nilaiTotal - modal.modalAktual,
        invoicePelunasanKeluar,
        jatuhTempo,
        terlambat,
        hariTerlambat:
          terlambat && jatuhTempo ? hariTerlambat(jatuhTempo, today) : 0,
      };
    })
    .sort((a, b) => b.nilaiTotal - a.nilaiTotal);

  const omsetBulanan = rekapOmsetPerBulan(
    rekapPenawaran.map((r) => ({
      tanggal: r.tanggal,
      nilaiTotal: r.nilaiTotal,
      modalAktual: r.modalAktual,
    })),
  );

  const omsetTahunan = rekapOmsetPerTahun(
    rekapPenawaran.map((r) => ({
      tanggal: r.tanggal,
      nilaiTotal: r.nilaiTotal,
      terbayar: r.terbayar,
      modalAktual: r.modalAktual,
    })),
  );

  const piutangPerKontraktor = rekapPiutangPerKontraktor(
    rekapPenawaran.map((r) => ({
      kontraktorId: r.kontraktorId,
      kontraktorNama: r.kontraktorNama,
      sisa: r.sisa,
    })),
  );
  const totalPiutang = piutangPerKontraktor.reduce(
    (acc, row) => acc + row.piutang,
    0,
  );

  const uangMasuk = (pembayaranRes.data ?? []).reduce(
    (acc, row) => acc + Number(row.jumlah || 0),
    0,
  );

  const modalRows: LokasiModalRow[] = [];

  for (const lokasi of lokasiRows) {
    const penawaranIdsLokasi = penawaranList
      .filter((p) => p.lokasi_id === lokasi.id)
      .map((p) => p.id);

    let modalEstimasi = 0;
    let modalAktual = 0;
    for (const id of penawaranIdsLokasi) {
      const m = modalByPenawaran.get(id);
      if (!m) continue;
      modalEstimasi += m.modalRAB;
      modalAktual += m.modalAktual;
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
  // Per proyek: modal keluar yang belum tertutup uang masuk proyek itu sendiri.
  const pribadiTerpakai = totalTalangan(rekapPenawaran);

  return (
    <AppShell
      title="Management"
      description="Ringkasan proyek MaxiSteel — kontrak, lokasi, kas, omset, dan modal."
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
        totalPiutang={totalPiutang}
        piutangPerKontraktor={piutangPerKontraktor}
        totalEstimasi={totalEstimasi}
        totalAktual={totalAktual}
        totalSelisih={totalSelisih}
        modalRows={modalRows}
        omsetBulanan={omsetBulanan}
        omsetTahunan={omsetTahunan}
        tahunIniKey={today.slice(0, 4)}
        bulanIniKey={today.slice(0, 7)}
        rekapPenawaran={rekapPenawaran}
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
