"use client";

import Link from "next/link";

import { OwnerSecret } from "@/components/edit-auth/owner-secret";
import { formatCurrency } from "@/lib/format";

export type DashboardModalRow = {
  id: string;
  alamat: string;
  kontraktorId: string;
  kontraktorNama: string;
  modalEstimasi: number;
  modalAktual: number;
};

type Props = {
  uangMasuk: number;
  uangKeluar: number;
  pribadiTerpakai: number;
  totalEstimasi: number;
  totalAktual: number;
  totalSelisih: number;
  modalRows: DashboardModalRow[];
};

export function OwnerDashboardFinance({
  uangMasuk,
  uangKeluar,
  pribadiTerpakai,
  totalEstimasi,
  totalAktual,
  totalSelisih,
  modalRows,
}: Props) {
  return (
    <OwnerSecret
      lockedTitle="Ringkasan kas & modal — hanya pemilik"
      lockedHint="Pegawai tidak melihat angka ini. Masukkan sandi edit untuk membuka."
    >
      <section className="mb-8 rounded-2xl border bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-black">Ringkasan Kas</h2>
            <p className="mt-1 text-sm text-slate-600">
              Uang masuk = pembayaran klien · Uang keluar = modal aktual ·
              Pribadi terpakai = max(0, keluar − masuk)
            </p>
          </div>
          <Link
            href="/finance"
            className="rounded-xl border border-slate-900 bg-slate-200 px-3 py-2 text-sm font-medium text-black"
          >
            Buka Finance →
          </Link>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <StatCard label="Uang masuk" value={formatCurrency(uangMasuk)} />
          <StatCard label="Uang keluar" value={formatCurrency(uangKeluar)} />
          <StatCard
            label="Uang pribadi terpakai"
            value={formatCurrency(pribadiTerpakai)}
            valueClassName={
              pribadiTerpakai > 0 ? "text-rose-700" : "text-green-700"
            }
          />
        </div>
      </section>

      <section className="rounded-2xl border bg-white p-6 shadow-sm">
        <div>
          <h2 className="text-lg font-semibold text-black">
            Ringkasan Modal per Alamat Proyek
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Estimasi = bahan RAB + ongkos · Aktual = bahan aktual + ongkos
            (modal/biaya, bukan harga jual). Isi detail modal lewat Finance /
            penawaran → tautan khusus pemilik.
          </p>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <StatCard
            label="Total Modal RAB"
            value={formatCurrency(totalEstimasi)}
          />
          <StatCard
            label="Total Modal Aktual"
            value={formatCurrency(totalAktual)}
          />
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
              </Link>
              .
            </p>
          ) : (
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2 font-medium">Alamat</th>
                  <th className="px-3 py-2 font-medium">Kontraktor</th>
                  <th className="px-3 py-2 font-medium text-right">Modal RAB</th>
                  <th className="px-3 py-2 font-medium text-right">
                    Modal Aktual
                  </th>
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
    </OwnerSecret>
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
