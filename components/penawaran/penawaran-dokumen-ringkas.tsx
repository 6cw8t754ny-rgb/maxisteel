"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import {
  labelJenisDokumen,
  labelStatusInvoice,
  type DokumenJenis,
} from "@/lib/dokumen-list";
import { formatCurrency, formatDate } from "@/lib/format";
import {
  labelJenisInvoice,
  labelStatusPoBahan,
  labelStatusSuratJalan,
  nomorUrutCicilanInvoice,
} from "@/lib/penawaran";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Row = {
  id: string;
  jenis: DokumenJenis;
  nomor: string;
  tanggal: string;
  statusLabel: string;
  detail: string;
  pdfDibuat: boolean;
  dicetak: boolean;
};

type Props = {
  penawaranId: string;
  /** Compact untuk header penawaran di Modal */
  compact?: boolean;
};

export function PenawaranDokumenRingkas({
  penawaranId,
  compact = false,
}: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [invRes, sjRes, poRes] = await Promise.all([
      supabase
        .from("invoice_penawaran")
        .select("id, nomor, tanggal, status, jenis, nilai, created_at, pdf_dibuat_at, dicetak_at")
        .eq("penawaran_id", penawaranId)
        .order("tanggal", { ascending: false }),
      supabase
        .from("surat_jalan")
        .select("id, nomor, tanggal, status, penerima, pdf_dibuat_at, dicetak_at")
        .eq("penawaran_id", penawaranId)
        .order("tanggal", { ascending: false }),
      supabase
        .from("po_bahan")
        .select("id, nomor, tanggal, status, supplier, pdf_dibuat_at, dicetak_at")
        .eq("penawaran_id", penawaranId)
        .order("tanggal", { ascending: false }),
    ]);

    if (invRes.error) {
      setError(invRes.error.message);
      return;
    }
    if (sjRes.error) {
      setError(sjRes.error.message);
      return;
    }

    const next: Row[] = [];

    for (const inv of invRes.data ?? []) {
      const urutan = nomorUrutCicilanInvoice(invRes.data ?? [], inv.id);
      next.push({
        id: inv.id,
        jenis: "invoice",
        nomor: inv.nomor,
        tanggal: inv.tanggal,
        statusLabel: labelStatusInvoice(inv.status),
        detail: `${labelJenisInvoice(inv.jenis, urutan)} · masuk ${formatDate(inv.tanggal)} · ${formatCurrency(Number(inv.nilai) || 0)}`,
        pdfDibuat: Boolean(inv.pdf_dibuat_at),
        dicetak: Boolean(inv.dicetak_at),
      });
    }

    for (const sj of sjRes.data ?? []) {
      next.push({
        id: sj.id,
        jenis: "surat_jalan",
        nomor: sj.nomor,
        tanggal: sj.tanggal,
        statusLabel: labelStatusSuratJalan(sj.status),
        detail: sj.penerima?.trim() ? `Penerima: ${sj.penerima}` : "—",
        pdfDibuat: Boolean(sj.pdf_dibuat_at),
        dicetak: Boolean(sj.dicetak_at),
      });
    }

    if (!poRes.error) {
      for (const po of poRes.data ?? []) {
        next.push({
          id: po.id,
          jenis: "po_bahan",
          nomor: po.nomor,
          tanggal: po.tanggal,
          statusLabel: labelStatusPoBahan(po.status),
          detail: po.supplier?.trim() ? `Penerima: ${po.supplier}` : "—",
          pdfDibuat: Boolean(po.pdf_dibuat_at),
          dicetak: Boolean(po.dicetak_at),
        });
      }
    }

    next.sort((a, b) => {
      if (a.tanggal === b.tanggal) return b.nomor.localeCompare(a.nomor);
      return b.tanggal.localeCompare(a.tanggal);
    });

    setRows(next);
    setError(null);
  }, [supabase, penawaranId]);

  useEffect(() => {
    void load();
    const ch = supabase
      .channel(`penawaran-dokumen-${penawaranId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "invoice_penawaran" },
        load,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "surat_jalan" },
        load,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "po_bahan" },
        load,
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [supabase, penawaranId, load]);

  const counts = {
    invoice: rows.filter((r) => r.jenis === "invoice").length,
    sj: rows.filter((r) => r.jenis === "surat_jalan").length,
    po: rows.filter((r) => r.jenis === "po_bahan").length,
  };

  return (
    <section
      className={`rounded-2xl border bg-white shadow-sm ${
        compact ? "p-4" : "p-6"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold text-black">
            Dokumen penawaran ini
          </h3>
          <p className="mt-1 text-xs text-slate-600">
            Invoice {counts.invoice} · Surat Jalan {counts.sj} · PO Bahan{" "}
            {counts.po}
          </p>
        </div>
      </div>

      {error ? (
        <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-black">
          {error}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">
          Belum ada Invoice, Surat Jalan, atau PO untuk penawaran ini.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-100">
          {rows.map((row) => (
            <li
              key={`${row.jenis}-${row.id}`}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${
                      row.jenis === "invoice"
                        ? "border-sky-200 bg-sky-50 text-sky-900"
                        : row.jenis === "surat_jalan"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                          : "border-amber-200 bg-amber-50 text-amber-900"
                    }`}
                  >
                    {labelJenisDokumen(row.jenis)}
                  </span>
                  <span className="font-medium text-black">{row.nomor}</span>
                  <span className="text-xs text-slate-500">
                    {formatDate(row.tanggal)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  {row.statusLabel} · {row.detail}
                </p>
              </div>
              <p className="shrink-0 text-xs text-slate-600">
                {row.pdfDibuat ? "PDF ✓" : "PDF —"}
                {" · "}
                {row.dicetak ? "Cetak ✓" : "Cetak —"}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
