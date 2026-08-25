"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import {
  formatDate,
  labelJenisDokumen,
  type DokumenJenis,
  type DokumenListRow,
} from "@/lib/dokumen-list";

type Props = {
  initialRows: DokumenListRow[];
};

const FILTERS: { value: "semua" | DokumenJenis; label: string }[] = [
  { value: "semua", label: "Semua" },
  { value: "invoice", label: "Invoice" },
  { value: "surat_jalan", label: "Surat Jalan" },
  { value: "po_bahan", label: "PO Bahan" },
];

export function DokumenList({ initialRows }: Props) {
  const [filter, setFilter] = useState<"semua" | DokumenJenis>("semua");
  const [q, setQ] = useState("");

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return initialRows.filter((row) => {
      if (filter !== "semua" && row.jenis !== filter) return false;
      if (!needle) return true;
      return (
        row.nomor.toLowerCase().includes(needle) ||
        row.penawaranNomor.toLowerCase().includes(needle) ||
        row.penawaranNama.toLowerCase().includes(needle) ||
        row.kontraktorNama.toLowerCase().includes(needle) ||
        row.alamat.toLowerCase().includes(needle) ||
        row.detail.toLowerCase().includes(needle)
      );
    });
  }, [initialRows, filter, q]);

  const counts = useMemo(() => {
    return {
      semua: initialRows.length,
      invoice: initialRows.filter((r) => r.jenis === "invoice").length,
      surat_jalan: initialRows.filter((r) => r.jenis === "surat_jalan").length,
      po_bahan: initialRows.filter((r) => r.jenis === "po_bahan").length,
    };
  }, [initialRows]);

  return (
    <section className="rounded-2xl border bg-white p-6 shadow-sm">
      <div className="mb-4 flex flex-wrap gap-2">
        <span className="rounded-full border border-slate-900 bg-slate-200 px-3 py-1.5 text-sm text-black">
          Daftar dokumen
        </span>
        <Link
          href="/dokumen/harga-beli"
          className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm text-black hover:border-slate-400"
        >
          Harga beli
        </Link>
      </div>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-black">Daftar dokumen</h2>
          <p className="mt-1 text-sm text-slate-600">
            Semua Invoice, Surat Jalan, dan PO Bahan yang sudah dibuat.
          </p>
        </div>
        <label className="block w-full text-sm font-medium text-black lg:max-w-xs">
          Cari
          <input
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            placeholder="Nomor, penawaran, kontraktor…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => setFilter(f.value)}
            className={`rounded-full border px-3 py-1.5 text-sm ${
              filter === f.value
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-slate-50 text-black hover:bg-slate-100"
            }`}
          >
            {f.label} ({counts[f.value]})
          </button>
        ))}
      </div>

      <div className="mt-6 overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2 font-medium">Jenis</th>
              <th className="px-3 py-2 font-medium">Nomor</th>
              <th className="px-3 py-2 font-medium">Tanggal</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Detail</th>
              <th className="px-3 py-2 font-medium">Penawaran / Proyek</th>
              <th className="px-3 py-2 font-medium">PDF / Cetak</th>
              <th className="px-3 py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-3 py-8 text-center text-slate-500"
                >
                  Belum ada dokumen{filter !== "semua" ? ` ${labelJenisDokumen(filter)}` : ""}.
                </td>
              </tr>
            ) : null}
            {rows.map((row) => (
              <tr
                key={`${row.jenis}-${row.id}`}
                className="border-b border-slate-100 align-top last:border-0"
              >
                <td className="px-3 py-3">
                  <span
                    className={`inline-block rounded-lg border px-2 py-0.5 text-xs font-medium ${
                      row.jenis === "invoice"
                        ? "border-sky-200 bg-sky-50 text-sky-900"
                        : row.jenis === "surat_jalan"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                          : "border-amber-200 bg-amber-50 text-amber-900"
                    }`}
                  >
                    {labelJenisDokumen(row.jenis)}
                  </span>
                </td>
                <td className="px-3 py-3 font-medium text-black">{row.nomor}</td>
                <td className="px-3 py-3 text-black">{formatDate(row.tanggal)}</td>
                <td className="px-3 py-3 text-black">{row.statusLabel}</td>
                <td className="px-3 py-3 text-slate-700">{row.detail}</td>
                <td className="px-3 py-3">
                  <p className="font-medium text-black">
                    {row.penawaranNomor || "—"}
                    {row.penawaranNama ? ` · ${row.penawaranNama}` : ""}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {row.kontraktorNama}
                    {row.alamat ? ` · ${row.alamat}` : ""}
                  </p>
                </td>
                <td className="px-3 py-3 text-xs text-slate-700">
                  <p>{row.pdfDibuat ? "PDF ✓" : "PDF —"}</p>
                  <p>{row.dicetak ? "Cetak ✓" : "Cetak —"}</p>
                </td>
                <td className="px-3 py-3 text-right">
                  {row.jenis === "po_bahan" ? (
                    <Link
                      href="/stok"
                      className="rounded-lg border border-slate-900 bg-slate-200 px-3 py-1.5 text-xs font-medium text-black hover:bg-slate-300"
                    >
                      Buka Stok
                    </Link>
                  ) : row.lokasiId ? (
                    <Link
                      href={`/modal/proyek/${row.lokasiId}`}
                      className="rounded-lg border border-slate-900 bg-slate-200 px-3 py-1.5 text-xs font-medium text-black hover:bg-slate-300"
                    >
                      Buka Modal
                    </Link>
                  ) : (
                    <span className="text-xs text-slate-400">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
