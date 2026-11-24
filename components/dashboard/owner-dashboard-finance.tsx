"use client";

import Link from "next/link";
import { useState } from "react";

import { OwnerSecret } from "@/components/edit-auth/owner-secret";
import type {
  OmsetBulananRow,
  OmsetTahunanRow,
  PiutangKontraktorRow,
} from "@/lib/finance";
import { talanganProyek } from "@/lib/finance";
import { formatCurrency, formatDate } from "@/lib/format";

export type DashboardModalRow = {
  id: string;
  alamat: string;
  kontraktorId: string;
  kontraktorNama: string;
  modalEstimasi: number;
  modalAktual: number;
};

export type DashboardRekapPenawaran = {
  penawaranId: string;
  lokasiId: string;
  nomor: string;
  nama: string;
  tanggal: string;
  alamat: string;
  kontraktorId: string;
  kontraktorNama: string;
  nilaiTotal: number;
  terbayar: number;
  sisa: number;
  modalAktual: number;
  /** Modal RAB (rencana) penawaran. */
  modalRab: number;
  margin: number;
  /** Invoice penawaran sudah terbit (dipakai untuk tampil margin & jatuh tempo). */
  invoicePelunasanKeluar: boolean;
  jatuhTempo: string | null;
  terlambat: boolean;
  hariTerlambat: number;
};

type Props = {
  uangMasuk: number;
  uangKeluar: number;
  pribadiTerpakai: number;
  totalPiutang: number;
  piutangPerKontraktor: PiutangKontraktorRow[];
  totalEstimasi: number;
  totalAktual: number;
  totalSelisih: number;
  modalRows: DashboardModalRow[];
  omsetBulanan: OmsetBulananRow[];
  omsetTahunan: OmsetTahunanRow[];
  tahunIniKey: string;
  bulanIniKey: string;
  rekapPenawaran: DashboardRekapPenawaran[];
};

export function OwnerDashboardFinance({
  uangMasuk,
  uangKeluar,
  pribadiTerpakai,
  totalPiutang,
  piutangPerKontraktor,
  totalEstimasi,
  totalAktual,
  totalSelisih,
  modalRows,
  omsetBulanan,
  omsetTahunan,
  tahunIniKey,
  bulanIniKey,
  rekapPenawaran,
}: Props) {
  const omsetBulanIni = omsetBulanan.find((b) => b.bulanKey === bulanIniKey);
  const talanganRows = rekapPenawaran
    .map((r) => ({ ...r, talangan: talanganProyek(r.modalAktual, r.terbayar) }))
    .filter((r) => r.talangan > 0)
    .sort((a, b) => b.talangan - a.talangan);
  const [hanyaRugi, setHanyaRugi] = useState(false);
  const labaRugiAll = rekapPenawaran
    .map((r) => ({
      ...r,
      labaRugi: r.nilaiTotal - r.modalAktual,
      marginPct: r.nilaiTotal > 0 ? ((r.nilaiTotal - r.modalAktual) / r.nilaiTotal) * 100 : null,
    }))
    .sort((a, b) => a.labaRugi - b.labaRugi);
  const labaRugiRows = hanyaRugi ? labaRugiAll.filter((r) => r.labaRugi < 0) : labaRugiAll;
  const totalLaba = labaRugiAll.reduce((a, r) => a + (r.labaRugi > 0 ? r.labaRugi : 0), 0);
  const totalRugi = labaRugiAll.reduce((a, r) => a + (r.labaRugi < 0 ? -r.labaRugi : 0), 0);
  const jumlahRugi = labaRugiAll.filter((r) => r.labaRugi < 0).length;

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
              Pribadi terpakai = jumlah talangan per proyek (modal keluar yang
              belum tertutup uang masuk proyek itu) · Piutang = sisa tagihan
              belum lunas
            </p>
          </div>
          <Link
            href="/finance"
            className="rounded-xl border border-slate-900 bg-slate-200 px-3 py-2 text-sm font-medium text-black"
          >
            Buka Finance →
          </Link>
        </div>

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
            label="Total piutang"
            value={formatCurrency(totalPiutang)}
            valueClassName={
              totalPiutang > 0 ? "text-amber-700" : "text-green-700"
            }
          />
        </div>
        {omsetBulanIni ? (
          <p className="mt-4 text-sm text-black">
            Bulan ini ({omsetBulanIni.label}): omset{" "}
            <strong>{formatCurrency(omsetBulanIni.omset)}</strong> · keuntungan{" "}
            <strong
              className={
                omsetBulanIni.keuntungan < 0 ? "text-rose-700" : "text-green-700"
              }
            >
              {formatCurrency(omsetBulanIni.keuntungan)}
            </strong>{" "}
            · {omsetBulanIni.jumlahPenawaran} penawaran
          </p>
        ) : null}
      </section>

      <section className="mb-8 rounded-2xl border bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-black">
          Uang pribadi untuk talangan proyek
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Proyek yang modal aktualnya sudah lebih besar dari uang yang masuk
          (DP, cicilan, pelunasan). Selisihnya adalah uang Anda yang terpakai
          menalangi proyek itu sampai klien membayar. Kolom piutang = sisa
          tagihan ke klien.
        </p>
        <div className="mt-6 overflow-x-auto">
          {talanganRows.length === 0 ? (
            <p className="text-sm text-slate-600">
              Tidak ada proyek yang sedang ditalangi.
            </p>
          ) : (
            <table className="w-full min-w-[820px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2 font-medium">Penawaran</th>
                  <th className="px-3 py-2 font-medium">Kontraktor / alamat</th>
                  <th className="px-3 py-2 font-medium text-right">Nilai kontrak</th>
                  <th className="px-3 py-2 font-medium text-right">Uang masuk</th>
                  <th className="px-3 py-2 font-medium text-right">Modal keluar</th>
                  <th className="px-3 py-2 font-medium text-right">Piutang</th>
                  <th className="px-3 py-2 font-medium text-right">Talangan</th>
                </tr>
              </thead>
              <tbody>
                {talanganRows.map((r) => (
                  <tr key={r.penawaranId} className="border-b border-slate-100">
                    <td className="px-3 py-3 font-medium text-black">
                      <Link
                        href={`/proyek/${r.lokasiId}/penawaran/${r.penawaranId}`}
                        className="hover:underline"
                      >
                        {r.nomor}
                      </Link>
                      <div className="text-xs font-normal text-slate-600">{r.nama}</div>
                    </td>
                    <td className="px-3 py-3 text-black">
                      {r.kontraktorNama}
                      <div className="text-xs text-slate-600">{r.alamat}</div>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-black">
                      {formatCurrency(r.nilaiTotal)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-black">
                      {formatCurrency(r.terbayar)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-black">
                      {formatCurrency(r.modalAktual)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-amber-700">
                      {formatCurrency(r.sisa)}
                    </td>
                    <td className="px-3 py-3 text-right font-medium tabular-nums text-rose-700">
                      {formatCurrency(r.talangan)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200">
                  <td className="px-3 py-3 font-semibold text-black" colSpan={5}>
                    Total uang pribadi terpakai ({talanganRows.length} proyek)
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-amber-700">
                    {formatCurrency(talanganRows.reduce((a, r) => a + r.sisa, 0))}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold tabular-nums text-rose-700">
                    {formatCurrency(pribadiTerpakai)}
                  </td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </section>

      <section className="mb-8 rounded-2xl border bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-black">
              Laba rugi per proyek
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Laba/rugi = nilai kontrak − modal aktual (bahan dibeli + ongkos
              aktual). Untuk proyek yang masih berjalan, modal aktual masih bisa
              naik. Nilai kontrak 0 biasanya berarti penawaran belum diisi.
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm text-black">
            <input
              type="checkbox"
              checked={hanyaRugi}
              onChange={(e) => setHanyaRugi(e.target.checked)}
            />
            Hanya yang rugi
          </label>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <StatCard
            label="Total laba (proyek untung)"
            value={formatCurrency(totalLaba)}
            valueClassName="text-green-700"
          />
          <StatCard
            label={`Total rugi (${jumlahRugi} proyek)`}
            value={formatCurrency(totalRugi)}
            valueClassName={totalRugi > 0 ? "text-rose-700" : "text-green-700"}
          />
          <StatCard
            label="Laba bersih"
            value={formatCurrency(totalLaba - totalRugi)}
            valueClassName={totalLaba - totalRugi < 0 ? "text-rose-700" : "text-green-700"}
          />
        </div>

        <div className="mt-6 overflow-x-auto">
          {labaRugiRows.length === 0 ? (
            <p className="text-sm text-slate-600">
              {hanyaRugi ? "Tidak ada proyek yang rugi." : "Belum ada penawaran."}
            </p>
          ) : (
            <table className="w-full min-w-[860px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2 font-medium">Penawaran</th>
                  <th className="px-3 py-2 font-medium">Kontraktor / alamat</th>
                  <th className="px-3 py-2 font-medium text-right">Nilai kontrak</th>
                  <th className="px-3 py-2 font-medium text-right">Modal RAB</th>
                  <th className="px-3 py-2 font-medium text-right">Modal aktual</th>
                  <th className="px-3 py-2 font-medium text-right">Laba / rugi</th>
                  <th className="px-3 py-2 font-medium text-right">Margin</th>
                </tr>
              </thead>
              <tbody>
                {labaRugiRows.map((r) => (
                  <tr key={r.penawaranId} className="border-b border-slate-100">
                    <td className="px-3 py-3 font-medium text-black">
                      <Link
                        href={`/proyek/${r.lokasiId}/penawaran/${r.penawaranId}`}
                        className="hover:underline"
                      >
                        {r.nomor}
                      </Link>
                      <div className="text-xs font-normal text-slate-600">{r.nama}</div>
                      {r.nilaiTotal === 0 ? (
                        <div className="text-xs font-normal text-amber-700">
                          Nilai kontrak 0 — cek penawaran
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 text-black">
                      {r.kontraktorNama}
                      <div className="text-xs text-slate-600">{r.alamat}</div>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-black">
                      {formatCurrency(r.nilaiTotal)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-black">
                      {formatCurrency(r.modalRab)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-black">
                      {formatCurrency(r.modalAktual)}
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-medium tabular-nums ${
                        r.labaRugi < 0 ? "text-rose-700" : "text-green-700"
                      }`}
                    >
                      {r.labaRugi < 0 ? "−" : ""}
                      {formatCurrency(Math.abs(r.labaRugi))}
                    </td>
                    <td
                      className={`px-3 py-3 text-right tabular-nums ${
                        r.labaRugi < 0 ? "text-rose-700" : "text-black"
                      }`}
                    >
                      {r.marginPct === null ? "—" : `${r.marginPct.toFixed(1)}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section className="mb-8 rounded-2xl border bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-black">
          Piutang per kontraktor
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Jumlah sisa tagihan (nilai kontrak − pembayaran) yang masih belum
          lunas, digabung per kontraktor.
        </p>
        <div className="mt-6 overflow-x-auto">
          {piutangPerKontraktor.length === 0 ? (
            <p className="text-sm text-slate-600">
              Tidak ada piutang. Semua penawaran sudah lunas atau belum ada sisa.
            </p>
          ) : (
            <table className="w-full min-w-[480px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2 font-medium">Kontraktor</th>
                  <th className="px-3 py-2 font-medium text-right">
                    Penawaran (sisa)
                  </th>
                  <th className="px-3 py-2 font-medium text-right">Piutang</th>
                </tr>
              </thead>
              <tbody>
                {piutangPerKontraktor.map((row) => (
                  <tr
                    key={row.kontraktorId}
                    className="border-b border-slate-100"
                  >
                    <td className="px-3 py-3 font-medium text-black">
                      {row.kontraktorId !== "__unknown__" ? (
                        <Link
                          href={`/kontraktor/${row.kontraktorId}`}
                          className="hover:underline"
                        >
                          {row.kontraktorNama}
                        </Link>
                      ) : (
                        row.kontraktorNama
                      )}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-black">
                      {row.jumlahPenawaran}
                    </td>
                    <td className="px-3 py-3 text-right font-medium tabular-nums text-amber-700">
                      {formatCurrency(row.piutang)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200">
                  <td className="px-3 py-3 font-semibold text-black">Total</td>
                  <td className="px-3 py-3 text-right tabular-nums text-black">
                    {piutangPerKontraktor.reduce(
                      (acc, r) => acc + r.jumlahPenawaran,
                      0,
                    )}
                  </td>
                  <td className="px-3 py-3 text-right font-semibold tabular-nums text-amber-700">
                    {formatCurrency(totalPiutang)}
                  </td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </section>

      <section className="mb-8 rounded-2xl border bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-black">
          Omset per tahun
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Penawaran dikelompokkan menurut tahun tanggal penawaran. Omset = total
          nilai kontrak; terbayar = uang yang sudah masuk dari penawaran tahun
          itu; keuntungan = omset − modal aktual.
        </p>
        <div className="mt-6 overflow-x-auto">
          {omsetTahunan.length === 0 ? (
            <p className="text-sm text-slate-600">Belum ada penawaran.</p>
          ) : (
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2 font-medium">Tahun</th>
                  <th className="px-3 py-2 font-medium text-right">Penawaran</th>
                  <th className="px-3 py-2 font-medium text-right">Omset</th>
                  <th className="px-3 py-2 font-medium text-right">Terbayar</th>
                  <th className="px-3 py-2 font-medium text-right">Modal aktual</th>
                  <th className="px-3 py-2 font-medium text-right">Keuntungan</th>
                </tr>
              </thead>
              <tbody>
                {omsetTahunan.map((t) => (
                  <tr
                    key={t.tahun}
                    className={`border-b border-slate-100 ${
                      t.tahun === tahunIniKey ? "bg-slate-50" : ""
                    }`}
                  >
                    <td className="px-3 py-3 font-medium text-black">{t.tahun}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-black">
                      {t.jumlahPenawaran}
                    </td>
                    <td className="px-3 py-3 text-right font-medium tabular-nums text-black">
                      {formatCurrency(t.omset)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-black">
                      {formatCurrency(t.terbayar)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-black">
                      {formatCurrency(t.modalAktual)}
                    </td>
                    <td
                      className={`px-3 py-3 text-right tabular-nums font-medium ${
                        t.keuntungan < 0 ? "text-rose-700" : "text-green-700"
                      }`}
                    >
                      {formatCurrency(t.keuntungan)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section className="mb-8 rounded-2xl border bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-black">
          Omset &amp; keuntungan per bulan
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Penawaran dikelompokkan menurut tanggal penawaran. Omset = total nilai
          kontrak bulan itu; keuntungan = omset − modal aktual.
        </p>
        <div className="mt-6 overflow-x-auto">
          {omsetBulanan.length === 0 ? (
            <p className="text-sm text-slate-600">Belum ada penawaran.</p>
          ) : (
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2 font-medium">Bulan</th>
                  <th className="px-3 py-2 font-medium text-right">Penawaran</th>
                  <th className="px-3 py-2 font-medium text-right">Omset</th>
                  <th className="px-3 py-2 font-medium text-right">Modal aktual</th>
                  <th className="px-3 py-2 font-medium text-right">Keuntungan</th>
                </tr>
              </thead>
              <tbody>
                {omsetBulanan.map((b) => (
                  <tr
                    key={b.bulanKey}
                    className={`border-b border-slate-100 ${
                      b.bulanKey === bulanIniKey ? "bg-slate-50" : ""
                    }`}
                  >
                    <td className="px-3 py-3 font-medium text-black">{b.label}</td>
                    <td className="px-3 py-3 text-right tabular-nums text-black">
                      {b.jumlahPenawaran}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-black">
                      {formatCurrency(b.omset)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-black">
                      {formatCurrency(b.modalAktual)}
                    </td>
                    <td
                      className={`px-3 py-3 text-right tabular-nums font-medium ${
                        b.keuntungan < 0 ? "text-rose-700" : "text-green-700"
                      }`}
                    >
                      {formatCurrency(b.keuntungan)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section className="mb-8 rounded-2xl border bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-black">
          Rekapitulasi proyek / penawaran
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Nilai, terbayar, sisa, dan modal per penawaran. Margin &amp; jatuh tempo
          muncul setelah <strong>invoice pelunasan</strong> PDF/cetak (bukan
          invoice utama/cicilan). Jatuh tempo = tanggal invoice pelunasan + 7
          hari.
        </p>
        <div className="mt-6 overflow-x-auto">
          {rekapPenawaran.length === 0 ? (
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
                {rekapPenawaran.map((row) => (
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
                        row.invoicePelunasanKeluar && row.margin < 0
                          ? "text-rose-700"
                          : "text-black"
                      }`}
                    >
                      {row.invoicePelunasanKeluar
                        ? formatCurrency(row.margin)
                        : "—"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-sm">
                      {row.invoicePelunasanKeluar && row.jatuhTempo ? (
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
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section className="rounded-2xl border bg-white p-6 shadow-sm">
        <div>
          <h2 className="text-lg font-semibold text-black">
            Ringkasan Modal per Alamat Proyek
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Estimasi = bahan RAB + ongkos · Aktual = bahan aktual + ongkos
            (modal/biaya, bukan harga jual).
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
