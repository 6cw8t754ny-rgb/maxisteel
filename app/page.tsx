import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import type {
  BiayaBahanPekerjaan,
  OngkosTukangPekerjaan,
} from "@/lib/database.types";
import { formatCurrency } from "@/lib/format";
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
  const [kontraktorCount, lokasiRes, kontraktorRes, pekerjaanCount] = await Promise.all([
    supabase.from("kontraktor").select("id", { count: "exact", head: true }),
    supabase
      .from("lokasi")
      .select("id, alamat, kontraktor_id")
      .order("created_at", { ascending: false }),
    supabase.from("kontraktor").select("id, nama"),
    supabase.from("pekerjaan").select("id", { count: "exact", head: true }),
  ]);

  const lokasiRows = lokasiRes.data ?? [];
  const kontraktorMap = Object.fromEntries(
    (kontraktorRes.data ?? []).map((k) => [k.id, k.nama]),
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

  return (
    <AppShell
      title="Dashboard"
      description="Ringkasan proyek MaxiSteel — kontrak, lokasi, dan modal."
    >
      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        <StatCard label="Kontraktor" value={kontraktorCount.count ?? 0} />
        <StatCard label="Lokasi Proyek" value={lokasiRows.length} />
        <StatCard label="Pekerjaan" value={pekerjaanCount.count ?? 0} />
      </div>

      <section className="rounded-2xl border bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-black">
              Ringkasan Modal per Alamat Proyek
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Estimasi = bahan RAB + ongkos · Aktual = bahan aktual + ongkos
              (ini modal/biaya, bukan harga jual)
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <StatCard label="Total Modal RAB" value={formatCurrency(totalEstimasi)} />
          <StatCard label="Total Modal Aktual" value={formatCurrency(totalAktual)} />
          <StatCard
            label="Total Selisih (aktual − estimasi)"
            value={formatCurrency(totalSelisih)}
            valueClassName={
              totalSelisih > 0
                ? "text-rose-700"
                : totalSelisih < 0
                  ? "text-green-700"
                  : undefined
            }
          />
        </div>

        <div className="mt-6 overflow-x-auto">
          {modalRows.length === 0 ? (
            <p className="text-sm text-slate-600">
              Belum ada alamat proyek.{" "}
              <Link href="/kontraktor" className="underline">
                Kelola kontraktor
              </Link>{" "}
              untuk menambah proyek.
            </p>
          ) : (
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2 font-medium">Alamat</th>
                  <th className="px-3 py-2 font-medium">Kontraktor</th>
                  <th className="px-3 py-2 font-medium text-right">Modal RAB</th>
                  <th className="px-3 py-2 font-medium text-right">Modal Aktual</th>
                  <th className="px-3 py-2 font-medium text-right">Selisih</th>
                </tr>
              </thead>
              <tbody>
                {modalRows.map((row) => {
                  const selisih = row.modalAktual - row.modalEstimasi;
                  return (
                    <tr key={row.id} className="border-b border-slate-100">
                      <td className="px-3 py-3">
                        <Link
                          href={`/proyek/${row.id}`}
                          className="font-medium text-black hover:underline"
                        >
                          {row.alamat}
                        </Link>
                      </td>
                      <td className="px-3 py-3 text-black">
                        <Link
                          href={`/kontraktor/${row.kontraktorId}`}
                          className="hover:underline"
                        >
                          {row.kontraktorNama}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-black">
                        {formatCurrency(row.modalEstimasi)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-black">
                        {formatCurrency(row.modalAktual)}
                      </td>
                      <td
                        className={`whitespace-nowrap px-3 py-3 text-right font-medium tabular-nums ${
                          selisih > 0
                            ? "text-rose-700"
                            : selisih < 0
                              ? "text-green-700"
                              : "text-black"
                        }`}
                      >
                        {formatCurrency(selisih)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section className="mt-6 rounded-2xl border bg-white p-6 text-black shadow-sm">
        <h2 className="text-lg font-semibold text-black">Mulai dari sini</h2>
        <p className="mt-2 text-sm text-black">
          Tambah kontraktor, kelola alamat proyek, isi biaya modal di item pekerjaan.
        </p>
        <Link
          href="/kontraktor"
          className="mt-6 inline-flex rounded-xl border border-slate-900 bg-slate-200 px-4 py-2.5 text-sm font-medium text-black"
        >
          Kelola Kontraktor →
        </Link>
      </section>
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
