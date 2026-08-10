"use client";

import { useMemo, useState } from "react";

import { InvoicePrintPanel } from "@/components/invoice/invoice-print-panel";
import { MoneyInput } from "@/components/ui/money-input";
import { useProtectedAction } from "@/hooks/use-protected-action";
import type {
  InvoicePenawaran,
  JenisInvoicePenawaran,
  SuratJalan,
} from "@/lib/database.types";
import { nextInvoiceNomor } from "@/lib/dokumen-nomor";
import { formatCurrency, formatDate, parseNumberId, todayLocalISO } from "@/lib/format";
import { labelJenisInvoice, labelStatusDokumen } from "@/lib/penawaran";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = {
  penawaranId: string;
  penawaranNomor: string;
  penawaranNama: string;
  nilaiTotal: number;
  sisaTagihan: number;
  kontraktorNama: string;
  alamatProyek: string;
  invoices: InvoicePenawaran[];
  suratJalanOpts: Pick<SuratJalan, "id" | "nomor" | "tanggal">[];
  onChange: () => void;
  onError: (message: string | null) => void;
};

type Draft = {
  nilai: string;
  keterangan: string;
  sumber: InvoicePenawaran["sumber"];
  surat_jalan_id: string;
};

const emptyDraft = (nilai: number): Draft => ({
  nilai: String(nilai || 0),
  keterangan: "",
  sumber: "penawaran",
  surat_jalan_id: "",
});

export function InvoicePenawaranBlocks({
  penawaranId,
  penawaranNomor,
  penawaranNama,
  nilaiTotal,
  sisaTagihan,
  kontraktorNama,
  alamatProyek,
  invoices,
  suratJalanOpts,
  onChange,
  onError,
}: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const runProtected = useProtectedAction();
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Record<JenisInvoicePenawaran, Draft>>({
    utama: emptyDraft(nilaiTotal),
    cicilan: emptyDraft(0),
    pelunasan: emptyDraft(sisaTagihan),
  });

  const utama = invoices.find((i) => i.jenis === "utama") ?? null;
  const pelunasan = invoices.find((i) => i.jenis === "pelunasan") ?? null;
  const cicilanList = invoices
    .filter((i) => i.jenis === "cicilan")
    .sort(
      (a, b) =>
        a.tanggal.localeCompare(b.tanggal) ||
        a.created_at.localeCompare(b.created_at),
    );

  function setDraft(jenis: JenisInvoicePenawaran, patch: Partial<Draft>) {
    setDrafts((prev) => ({ ...prev, [jenis]: { ...prev[jenis], ...patch } }));
  }

  async function buatInvoice(jenis: JenisInvoicePenawaran) {
    if (jenis === "utama" && utama) {
      onError("Invoice utama sudah ada (hanya 1×).");
      return;
    }
    if (jenis === "pelunasan" && pelunasan) {
      onError("Invoice pelunasan sudah ada (hanya 1×).");
      return;
    }
    const draft = drafts[jenis];
    if (draft.sumber === "surat_jalan" && !draft.surat_jalan_id) {
      onError("Pilih nomor surat jalan sebagai sumber invoice.");
      return;
    }
    setBusy(true);
    onError(null);
    try {
      const tanggal = todayLocalISO();
      const nomor = await nextInvoiceNomor(supabase, tanggal);
      const { error: err } = await supabase.from("invoice_penawaran").insert({
        penawaran_id: penawaranId,
        jenis,
        nomor,
        tanggal,
        nilai: parseNumberId(draft.nilai),
        status: "terbit",
        keterangan: draft.keterangan.trim(),
        sumber: draft.sumber,
        surat_jalan_id:
          draft.sumber === "surat_jalan" ? draft.surat_jalan_id || null : null,
      });
      if (err) {
        onError(err.message);
        return;
      }
      setDraft(jenis, emptyDraft(jenis === "pelunasan" ? sisaTagihan : 0));
      onChange();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Gagal membuat invoice");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border bg-white p-5 shadow-sm">
      <div>
        <h3 className="font-semibold text-black">Invoice</h3>
        <p className="mt-1 text-sm text-slate-600">
          Utama 1× · Cicilan boleh banyak · Pelunasan 1×. Progress item
          &quot;Invoice&quot; = utama/cicilan terbit. Margin &amp; jatuh tempo =
          setelah invoice pelunasan PDF/cetak.
        </p>
      </div>

      <InvoiceBlock
        title="Invoice utama"
        hint="Sekali per penawaran (tagihan kontrak / tahap awal)."
        invoice={utama}
        canCreate={!utama}
        busy={busy}
        draft={drafts.utama}
        onDraft={(p) => setDraft("utama", p)}
        penawaranNomor={penawaranNomor}
        suratJalanOpts={suratJalanOpts}
        onCreate={() => runProtected(() => void buatInvoice("utama"))}
        penawaranId={penawaranId}
        penawaranNama={penawaranNama}
        kontraktorNama={kontraktorNama}
        alamatProyek={alamatProyek}
        onChange={onChange}
        createLabel="Buat invoice utama"
      />

      <InvoiceBlock
        title="Invoice cicilan"
        hint="Boleh beberapa kali. Tiap baris punya nomor & cetak sendiri."
        invoice={null}
        list={cicilanList}
        canCreate
        busy={busy}
        draft={drafts.cicilan}
        onDraft={(p) => setDraft("cicilan", p)}
        penawaranNomor={penawaranNomor}
        suratJalanOpts={suratJalanOpts}
        onCreate={() => runProtected(() => void buatInvoice("cicilan"))}
        penawaranId={penawaranId}
        penawaranNama={penawaranNama}
        kontraktorNama={kontraktorNama}
        alamatProyek={alamatProyek}
        onChange={onChange}
        createLabel="Tambah invoice cicilan"
      />

      <InvoiceBlock
        title="Invoice pelunasan"
        hint="Sekali. Setelah PDF/cetak → margin & jatuh tempo di Management."
        invoice={pelunasan}
        canCreate={!pelunasan}
        busy={busy}
        draft={drafts.pelunasan}
        onDraft={(p) => setDraft("pelunasan", p)}
        penawaranNomor={penawaranNomor}
        suratJalanOpts={suratJalanOpts}
        onCreate={() => runProtected(() => void buatInvoice("pelunasan"))}
        penawaranId={penawaranId}
        penawaranNama={penawaranNama}
        kontraktorNama={kontraktorNama}
        alamatProyek={alamatProyek}
        onChange={onChange}
        createLabel="Buat invoice pelunasan"
      />
    </section>
  );
}

function InvoiceBlock({
  title,
  hint,
  invoice,
  list,
  canCreate,
  busy,
  draft,
  onDraft,
  penawaranNomor,
  suratJalanOpts,
  onCreate,
  penawaranId,
  penawaranNama,
  kontraktorNama,
  alamatProyek,
  onChange,
  createLabel = "Buat invoice",
}: {
  title: string;
  hint: string;
  invoice: InvoicePenawaran | null;
  list?: InvoicePenawaran[];
  canCreate: boolean;
  busy: boolean;
  draft: Draft;
  onDraft: (p: Partial<Draft>) => void;
  penawaranNomor: string;
  suratJalanOpts: Pick<SuratJalan, "id" | "nomor" | "tanggal">[];
  onCreate: () => void;
  penawaranId: string;
  penawaranNama: string;
  kontraktorNama: string;
  alamatProyek: string;
  onChange: () => void;
  createLabel?: string;
}) {
  const rows = list ?? (invoice ? [invoice] : []);

  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <h4 className="text-sm font-semibold text-black">{title}</h4>
      <p className="mt-0.5 text-xs text-slate-600">{hint}</p>

      {rows.length > 0 ? (
        <ul className="mt-3 space-y-4">
          {rows.map((row) => (
            <li key={row.id} className="rounded-lg border border-slate-100 p-3">
              <p className="text-sm text-black">
                <strong>{row.nomor}</strong> · {formatDate(row.tanggal)} ·{" "}
                {formatCurrency(Number(row.nilai))} ·{" "}
                {labelStatusDokumen(row.status)}
                {row.pdf_dibuat_at || row.dicetak_at ? (
                  <span className="text-xs text-slate-500">
                    {" "}
                    ·{row.pdf_dibuat_at ? " PDF" : ""}
                    {row.dicetak_at ? " Cetak" : ""}
                  </span>
                ) : null}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {labelJenisInvoice(row.jenis)} · sumber{" "}
                {row.sumber === "surat_jalan" ? "SJ" : `Penawaran ${penawaranNomor || "—"}`}
              </p>
              <InvoicePrintPanel
                penawaranId={penawaranId}
                penawaranNomor={penawaranNomor}
                invoice={row}
                penawaranNama={penawaranNama}
                kontraktorNama={kontraktorNama}
                alamatProyek={alamatProyek}
                onInvoiceChange={() => onChange()}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-slate-500">Belum dibuat.</p>
      )}

      {canCreate ? (
        <form
          className="mt-3 grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            onCreate();
          }}
        >
          <MoneyInput
            label="Nilai (Rp)"
            value={draft.nilai}
            onChange={(v) => onDraft({ nilai: v })}
          />
          <label className="block text-sm font-medium text-black">
            Sumber
            <select
              className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
              value={draft.sumber}
              onChange={(e) =>
                onDraft({
                  sumber: e.target.value as InvoicePenawaran["sumber"],
                  surat_jalan_id:
                    e.target.value === "surat_jalan" ? draft.surat_jalan_id : "",
                })
              }
            >
              <option value="penawaran">
                No. penawaran ({penawaranNomor || "—"})
              </option>
              <option value="surat_jalan">No. surat jalan</option>
            </select>
          </label>
          {draft.sumber === "surat_jalan" ? (
            <label className="block text-sm font-medium text-black sm:col-span-2">
              Nomor surat jalan
              <select
                className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                value={draft.surat_jalan_id}
                required
                onChange={(e) => onDraft({ surat_jalan_id: e.target.value })}
              >
                <option value="">— Pilih SJ —</option>
                {suratJalanOpts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nomor} · {formatDate(s.tanggal)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="block text-sm font-medium text-black sm:col-span-2">
            Keterangan
            <input
              className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
              value={draft.keterangan}
              onChange={(e) => onDraft({ keterangan: e.target.value })}
            />
          </label>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl border border-slate-900 bg-slate-200 px-4 py-2 text-sm text-black disabled:opacity-50"
            >
              {createLabel}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
