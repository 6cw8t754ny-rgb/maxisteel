"use client";

import { useMemo, useState } from "react";

import {
  HARI_RENTANG_HARGA_BELI,
  labelHarga,
  labelTanggalPo,
  ringkasHargaBeli,
  type HargaBeliTransaksi,
} from "@/lib/harga-beli";
import { formatQty } from "@/lib/format";

type Props = {
  awalISO: string;
  akhirISO: string;
  transaksi: HargaBeliTransaksi[];
};

export function HargaBeliList({ awalISO, akhirISO, transaksi }: Props) {
  const [q, setQ] = useState("");
  const [supplier, setSupplier] = useState("semua");

  const suppliers = useMemo(() => {
    const set = new Set(
      transaksi.map((r) => r.supplier.trim()).filter(Boolean),
    );
    return Array.from(set).sort();
  }, [transaksi]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return transaksi
      .filter((r) => {
        if (supplier !== "semua" && r.supplier !== supplier) return false;
        if (!needle) return true;
        return (
          r.barang.toLowerCase().includes(needle) ||
          r.ukuran.toLowerCase().includes(needle) ||
          r.supplier.toLowerCase().includes(needle) ||
          r.nomorPo.toLowerCase().includes(needle)
        );
      })
      .sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  }, [transaksi, q, supplier]);

  const ringkasan = useMemo(() => ringkasHargaBeli(filtered), [filtered]);

  const highlightMin =
    ringkasan.length > 0
      ? Math.min(...ringkasan.map((r) => r.hargaMin))
      : null;

  return (
    <section className="space-y-6">
      <section className="rounded-2xl border bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-black">
              Harga terendah per barang
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Dari PO Bahan {HARI_RENTANG_HARGA_BELI} hari terakhir (
              {labelTanggalPo(awalISO)} – {labelTanggalPo(akhirISO)}). Filter
              supplier untuk bandingkan toko tertentu.
            </p>
          </div>
          <div className="grid w-full gap-3 sm:grid-cols-2 lg:max-w-lg">
            <label className="block text-sm font-medium text-black">
              Cari
              <input
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                placeholder="Barang, ukuran, supplier, PO…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
            <label className="block text-sm font-medium text-black">
              Supplier
              <select
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
              >
                <option value="semua">Semua supplier</option>
                {suppliers.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2 font-medium">Barang</th>
                <th className="px-3 py-2 font-medium">Ukuran</th>
                <th className="px-3 py-2 font-medium">Supplier termurah</th>
                <th className="px-3 py-2 font-medium text-right">Harga</th>
                <th className="px-3 py-2 font-medium">PO</th>
                <th className="px-3 py-2 font-medium">Tanggal</th>
                <th className="px-3 py-2 font-medium text-right">Riwayat</th>
              </tr>
            </thead>
            <tbody>
              {ringkasan.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-3 py-8 text-center text-slate-500"
                  >
                    Belum ada data di 1 bulan terakhir. Isi harga satuan saat
                    menambah item PO, dan isi penerima/supplier di header PO.
                  </td>
                </tr>
              ) : null}
              {ringkasan.map((r) => {
                const hot =
                  highlightMin !== null && r.hargaMin === highlightMin;
                return (
                  <tr
                    key={r.key}
                    className={`border-b border-slate-100 last:border-0 ${
                      hot ? "bg-emerald-50" : ""
                    }`}
                  >
                    <td className="px-3 py-2 font-medium text-black">
                      {r.barang}
                    </td>
                    <td className="px-3 py-2 text-black">{r.ukuran || "—"}</td>
                    <td className="px-3 py-2 text-black">
                      {r.supplierMin || "—"}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-black">
                      {labelHarga(r.hargaMin)}
                    </td>
                    <td className="px-3 py-2 text-black">{r.nomorPoMin}</td>
                    <td className="px-3 py-2 text-black">
                      {labelTanggalPo(r.tanggalMin)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-black">
                      {r.jumlahTransaksi}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-black">
          Riwayat pembelian (dari PO · 1 bulan)
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Transaksi PO dalam rentang yang cocok filter — bandingkan harga antar
          waktu / supplier.
        </p>
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2 font-medium">Tanggal</th>
                <th className="px-3 py-2 font-medium">PO</th>
                <th className="px-3 py-2 font-medium">Barang</th>
                <th className="px-3 py-2 font-medium">Ukuran</th>
                <th className="px-3 py-2 font-medium">Supplier</th>
                <th className="px-3 py-2 font-medium text-right">Qty</th>
                <th className="px-3 py-2 font-medium text-right">Harga</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-3 py-8 text-center text-slate-500"
                  >
                    Tidak ada transaksi yang cocok di 1 bulan terakhir.
                  </td>
                </tr>
              ) : null}
              {filtered.map((r, i) => (
                <tr
                  key={`${r.nomorPo}-${r.barang}-${r.tanggal}-${i}`}
                  className="border-b border-slate-100 last:border-0"
                >
                  <td className="px-3 py-2 text-black">
                    {labelTanggalPo(r.tanggal)}
                  </td>
                  <td className="px-3 py-2 text-black">{r.nomorPo}</td>
                  <td className="px-3 py-2 font-medium text-black">
                    {r.barang}
                  </td>
                  <td className="px-3 py-2 text-black">{r.ukuran || "—"}</td>
                  <td className="px-3 py-2 text-black">
                    {r.supplier || "—"}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-black">
                    {formatQty(r.qty)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-black">
                    {labelHarga(r.hargaSatuan)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  );
}
