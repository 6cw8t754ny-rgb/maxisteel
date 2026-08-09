import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { OwnerFinanceGate } from "@/components/edit-auth/owner-finance-gate";
import type {
  BiayaBahanPekerjaan,
  InvoicePenawaran,
  OngkosTukangPekerjaan,
  PembayaranPenawaran,
} from "@/lib/database.types";
import {
  hariTerlambat,
  isLewatJatuhTempo,
  jatuhTempoDariInvoice,
  uangPribadiTerpakai,
} from "@/lib/finance";
import { formatCurrency, formatDate, todayLocalISO } from "@/lib/format";
import { groupByPekerjaanId, hitungModalItem } from "@/lib/modal";
import { ringkasanKeuanganPenawaran } from "@/lib/penawaran";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type FinanceRow = {
  penawaranId: string;
  lokasiId: string;
  nomor: string;
  nama: string;
  alamat: string;
  kontraktorId: string;
  kontraktorNama: string;
  nilaiTotal: number;
  terbayar: number;
  sisa: number;
  modalRAB: number;
  modalAktual: number;
  margin: number;
  invoiceTanggal: string | null;
  invoiceNomor: string | null;
  invoiceStatus: InvoicePenawaran["status"] | null;
  jatuhTempo: string | null;
  terlambat: boolean;
  hariTerlambat: number;
};

function isMissingRelationError(message: string) {
  const lower = message.toLowerCase();
  return (
    lower.includes("does not exist") ||
    lower.includes("could not find the table") ||
    lower.includes("schema cache")
  );
}

export default async function FinancePage() {
  const supabase = createSupabaseServerClient();
  const today = todayLocalISO();

  const [penawaranRes, lokasiRes, kontraktorRes, pembayaranRes, invoiceRes] =
    await Promise.all([
      supabase
        .from("penawaran")
        .select("id, lokasi_id, nomor, nama, nilai_total, tanggal")
        .order("tanggal", { ascending: false }),
      supabase.from("lokasi").select("id, alamat, kontraktor_id"),
      supabase.from("kontraktor").select("id, nama"),
      supabase.from("pembayaran_penawaran").select("*"),
      supabase.from("invoice_penawaran").select("*"),
    ]);

  const lokasiMap = Object.fromEntries(
    (lokasiRes.data ?? []).map((l) => [l.id, l]),
  );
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
  const invoiceTerbitByPenawaran = new Map<string, InvoicePenawaran>();
  for (const row of (invoiceRes.data ?? []) as InvoicePenawaran[]) {
    if (row.status !== "terbit") continue;
    const prev = invoiceTerbitByPenawaran.get(row.penawaran_id);
    if (!prev || row.tanggal > prev.tanggal || row.created_at > prev.created_at) {
      invoiceTerbitByPenawaran.set(row.penawaran_id, row);
    }
  }

  const penawaranIds = (penawaranRes.data ?? []).map((p) => p.id);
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

  const rows: FinanceRow[] = (penawaranRes.data ?? []).map((p) => {
    const lokasi = lokasiMap[p.lokasi_id];
    const kontraktorId = lokasi?.kontraktor_id ?? "";
    const pembayaran = pembayaranByPenawaran.get(p.id) ?? [];
    const ringkas = ringkasanKeuanganPenawaran(
      { nilai_total: Number(p.nilai_total) },
      pembayaran,
    );
    const modal = modalByPenawaran.get(p.id) ?? { modalRAB: 0, modalAktual: 0 };
    const invoice = invoiceTerbitByPenawaran.get(p.id) ?? null;
    const jatuhTempo = invoice
      ? jatuhTempoDariInvoice(invoice.tanggal)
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
      alamat: lokasi?.alamat ?? "—",
      kontraktorId,
      kontraktorNama: kontraktorMap[kontraktorId] ?? "—",
      nilaiTotal: ringkas.nilaiTotal,
      terbayar: ringkas.totalTerbayar,
      sisa: ringkas.sisaTagihan,
      modalRAB: modal.modalRAB,
      modalAktual: modal.modalAktual,
      margin: ringkas.nilaiTotal - modal.modalAktual,
      invoiceTanggal: invoice?.tanggal ?? null,
      invoiceNomor: invoice?.nomor ?? null,
      invoiceStatus: invoice?.status ?? null,
      jatuhTempo,
      terlambat,
      hariTerlambat: terlambat && jatuhTempo ? hariTerlambat(jatuhTempo, today) : 0,
    };
  });

  const uangMasuk = rows.reduce((acc, r) => acc + r.terbayar, 0);
  const uangKeluar = rows.reduce((acc, r) => acc + r.modalAktual, 0);
  const pribadiTerpakai = uangPribadiTerpakai(uangKeluar, uangMasuk);
  const totalPiutang = rows.reduce((acc, r) => acc + r.sisa, 0);
  const totalNilai = rows.reduce((acc, r) => acc + r.nilaiTotal, 0);

  const terlambatRows = [...rows]
    .filter((r) => r.terlambat)
    .sort((a, b) => b.hariTerlambat - a.hariTerlambat || b.sisa - a.sisa);

  const belumLunasRows = [...rows]
    .filter((r) => r.sisa > 0)
    .sort((a, b) => {
      if (a.terlambat !== b.terlambat) return a.terlambat ? -1 : 1;
      if (a.jatuhTempo && b.jatuhTempo) {
        const c = a.jatuhTempo.localeCompare(b.jatuhTempo);
        if (c !== 0) return c;
      } else if (a.jatuhTempo) return -1;
      else if (b.jatuhTempo) return 1;
      return b.sisa - a.sisa;
    });

  const rekapRows = [...rows].sort((a, b) => b.nilaiTotal - a.nilaiTotal);

  return (
    <AppShell
      title="Finance"
      description="Kas, piutang, jatuh tempo (invoice + 7 hari), dan rekapitulasi proyek."
    >
      <OwnerFinanceGate>
      <section className="mb-8 rounded-2xl border bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-black">Ringkasan keuangan</h2>
        <p className="mt-1 text-sm text-slate-600">
          Jatuh tempo dihitung otomatis: 1 minggu setelah tanggal invoice
          terbit. Belum lunas + lewat jatuh tempo = daftar prioritas di bawah.
        </p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Uang masuk" value={formatCurrency(uangMasuk)} />
          <StatCard label="Uang keluar" value={formatCurrency(uangKeluar)} />
          <StatCard
            label="Uang pribadi terpakai"
            value={formatCurrency(pribadiTerpakai)}
            valueClassName={
              pribadiTerpakai > 0 ? "text-rose-700" : "text-green-700"
            }
          />
          <StatCard
            label="Total piutang (belum lunas)"
            value={formatCurrency(totalPiutang)}
            valueClassName={totalPiutang > 0 ? "text-amber-700" : undefined}
          />
        </div>
        <p className="mt-4 text-sm text-slate-600">
          Nilai seluruh penawaran: {formatCurrency(totalNilai)} ·{" "}
          {terlambatRows.length} jatuh tempo · {belumLunasRows.length} belum
          lunas
        </p>
      </section>

      <section className="mb-8 rounded-2xl border border-rose-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-black">
          Jatuh tempo — belum pelunasan
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Invoice sudah terbit, lewat 7 hari, dan masih ada sisa tagihan.
        </p>
        <div className="mt-6 overflow-x-auto">
          {terlambatRows.length === 0 ? (
            <p className="text-sm text-slate-600">
              Tidak ada penawaran yang jatuh tempo saat ini.
            </p>
          ) : (
            <FinanceTable rows={terlambatRows} showTerlambat />
          )}
        </div>
      </section>

      <section className="mb-8 rounded-2xl border bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-black">Piutang — belum lunas</h2>
        <p className="mt-1 text-sm text-slate-600">
          Semua penawaran dengan sisa tagihan &gt; 0 (termasuk yang belum
          invoice / belum jatuh tempo).
        </p>
        <div className="mt-6 overflow-x-auto">
          {belumLunasRows.length === 0 ? (
            <p className="text-sm text-slate-600">Semua penawaran sudah lunas.</p>
          ) : (
            <FinanceTable rows={belumLunasRows} showTerlambat />
          )}
        </div>
      </section>

      <section className="rounded-2xl border bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-black">
          Rekapitulasi proyek / penawaran
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Nilai, terbayar, sisa, modal, dan margin per penawaran.
        </p>
        <div className="mt-6 overflow-x-auto">
          {rekapRows.length === 0 ? (
            <p className="text-sm text-slate-600">
              Belum ada penawaran.{" "}
              <Link href="/kontraktor" className="underline">
                Mulai dari kontraktor
              </Link>
              .
            </p>
          ) : (
            <table className="w-full min-w-[960px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2 font-medium">Penawaran</th>
                  <th className="px-3 py-2 font-medium">Proyek</th>
                  <th className="px-3 py-2 font-medium text-right">Nilai</th>
                  <th className="px-3 py-2 font-medium text-right">Terbayar</th>
                  <th className="px-3 py-2 font-medium text-right">Sisa</th>
                  <th className="px-3 py-2 font-medium text-right">Modal aktual</th>
                  <th className="px-3 py-2 font-medium text-right">Margin</th>
                  <th className="px-3 py-2 font-medium">Jatuh tempo</th>
                </tr>
              </thead>
              <tbody>
                {rekapRows.map((row) => (
                  <tr key={row.penawaranId} className="border-b border-slate-100">
                    <td className="px-3 py-3">
                      <Link
                        href={`/proyek/${row.lokasiId}/penawaran/${row.penawaranId}`}
                        className="font-medium text-black hover:underline"
                      >
                        {row.nama || row.nomor}
                      </Link>
                      <p className="text-xs text-slate-500">{row.nomor}</p>
                    </td>
                    <td className="px-3 py-3 text-black">
                      <div>{row.alamat}</div>
                      <p className="text-xs text-slate-500">{row.kontraktorNama}</p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                      {formatCurrency(row.nilaiTotal)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                      {formatCurrency(row.terbayar)}
                    </td>
                    <td
                      className={`whitespace-nowrap px-3 py-3 text-right font-medium tabular-nums ${
                        row.sisa > 0 ? "text-amber-700" : "text-green-700"
                      }`}
                    >
                      {formatCurrency(row.sisa)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                      {formatCurrency(row.modalAktual)}
                    </td>
                    <td
                      className={`whitespace-nowrap px-3 py-3 text-right font-medium tabular-nums ${
                        row.margin < 0 ? "text-rose-700" : "text-black"
                      }`}
                    >
                      {formatCurrency(row.margin)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-sm">
                      {row.jatuhTempo ? (
                        <span
                          className={
                            row.terlambat
                              ? "font-medium text-rose-700"
                              : "text-black"
                          }
                        >
                          {formatDate(row.jatuhTempo)}
                          {row.terlambat
                            ? ` · +${row.hariTerlambat} hari`
                            : ""}
                        </span>
                      ) : (
                        <span className="text-slate-500">Belum invoice terbit</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
      </OwnerFinanceGate>
    </AppShell>
  );
}

function FinanceTable({
  rows,
  showTerlambat,
}: {
  rows: FinanceRow[];
  showTerlambat?: boolean;
}) {
  return (
    <table className="w-full min-w-[800px] border-collapse text-left text-sm">
      <thead>
        <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
          <th className="px-3 py-2 font-medium">Penawaran</th>
          <th className="px-3 py-2 font-medium">Proyek</th>
          <th className="px-3 py-2 font-medium text-right">Sisa</th>
          <th className="px-3 py-2 font-medium">Invoice</th>
          <th className="px-3 py-2 font-medium">Jatuh tempo</th>
          {showTerlambat ? (
            <th className="px-3 py-2 font-medium">Status</th>
          ) : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.penawaranId} className="border-b border-slate-100">
            <td className="px-3 py-3">
              <Link
                href={`/proyek/${row.lokasiId}/penawaran/${row.penawaranId}`}
                className="font-medium text-black hover:underline"
              >
                {row.nama || row.nomor}
              </Link>
              <p className="text-xs text-slate-500">{row.nomor}</p>
            </td>
            <td className="px-3 py-3 text-black">
              <div>{row.alamat}</div>
              <p className="text-xs text-slate-500">{row.kontraktorNama}</p>
            </td>
            <td className="whitespace-nowrap px-3 py-3 text-right font-medium tabular-nums text-amber-700">
              {formatCurrency(row.sisa)}
            </td>
            <td className="whitespace-nowrap px-3 py-3 text-sm text-black">
              {row.invoiceTanggal ? (
                <>
                  {row.invoiceNomor || "—"}
                  <p className="text-xs text-slate-500">
                    {formatDate(row.invoiceTanggal)}
                  </p>
                </>
              ) : (
                <span className="text-slate-500">Belum terbit</span>
              )}
            </td>
            <td className="whitespace-nowrap px-3 py-3 text-sm">
              {row.jatuhTempo ? (
                formatDate(row.jatuhTempo)
              ) : (
                <span className="text-slate-500">—</span>
              )}
            </td>
            {showTerlambat ? (
              <td className="whitespace-nowrap px-3 py-3 text-sm">
                {row.terlambat ? (
                  <span className="font-medium text-rose-700">
                    Terlambat {row.hariTerlambat} hari
                  </span>
                ) : row.jatuhTempo ? (
                  <span className="text-slate-600">Belum jatuh tempo</span>
                ) : (
                  <span className="text-slate-500">Menunggu invoice</span>
                )}
              </td>
            ) : null}
          </tr>
        ))}
      </tbody>
    </table>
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
