"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import type {
  InvoicePenawaran,
  Pekerjaan,
  PembayaranPenawaran,
} from "@/lib/database.types";
import { formatDate } from "@/lib/format";
import { buildInvoicePdf, pdfBytesToBlobUrl } from "@/lib/invoice-pdf";
import { sumPembayaran } from "@/lib/penawaran";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = {
  penawaranId: string;
  invoice: InvoicePenawaran | null;
  penawaranNama: string;
  kontraktorNama: string;
  alamatProyek: string;
  onInvoiceChange: (row: InvoicePenawaran | null) => void;
};

type GeneratedPdf = {
  url: string;
  bytes: Uint8Array;
};

async function fetchKopBytes(url: string): Promise<Uint8Array | null> {
  if (!url) return null;
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) return null;
  return new Uint8Array(await res.arrayBuffer());
}

function downloadPdfBytes(bytes: Uint8Array, filename: string) {
  const copy = Uint8Array.from(bytes);
  const blob = new Blob([copy], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Buka dialog print browser — user pilih printer fisik atau Save as PDF. */
async function openPrinterDialog(pdfUrl: string): Promise<void> {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("title", "Cetak invoice");
  iframe.style.cssText =
    "position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none";
  iframe.src = pdfUrl;
  document.body.appendChild(iframe);

  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    iframe.onload = () => finish();
    setTimeout(finish, 2000);
  });

  try {
    const win = iframe.contentWindow;
    if (!win) throw new Error("iframe kosong");
    win.focus();
    win.print();
  } catch {
    const popup = window.open(pdfUrl, "_blank", "noopener,noreferrer");
    if (popup) {
      popup.focus();
      setTimeout(() => {
        try {
          popup.print();
        } catch {
          /* user bisa print manual dari tab PDF */
        }
      }, 800);
    } else {
      throw new Error(
        "Popup diblokir. Izinkan popup, lalu coba lagi — atau pakai Unduh PDF.",
      );
    }
  }

  setTimeout(() => iframe.remove(), 120_000);
}

export function InvoicePrintPanel({
  penawaranId,
  invoice,
  penawaranNama,
  kontraktorNama,
  alamatProyek,
  onInvoiceChange,
}: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const { runProtected } = useEditAuth();
  const [kopUrl, setKopUrl] = useState("");
  const [items, setItems] = useState<Pekerjaan[]>([]);
  const [pembayaran, setPembayaran] = useState<PembayaranPenawaran[]>([]);
  const [pdf, setPdf] = useState<GeneratedPdf | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const locked = Boolean(invoice?.dicetak_at);

  useEffect(() => {
    void (async () => {
      const [kopRes, pkRes, bayarRes] = await Promise.all([
        supabase
          .from("pengaturan_dokumen")
          .select("kop_invoice_url")
          .eq("id", 1)
          .maybeSingle(),
        supabase
          .from("pekerjaan")
          .select("*")
          .eq("penawaran_id", penawaranId)
          .order("created_at", { ascending: true }),
        supabase
          .from("pembayaran_penawaran")
          .select("*")
          .eq("penawaran_id", penawaranId),
      ]);
      setKopUrl(kopRes.data?.kop_invoice_url ?? "");
      setItems(pkRes.data ?? []);
      setPembayaran(bayarRes.data ?? []);
    })();
  }, [supabase, penawaranId]);

  useEffect(() => {
    return () => {
      if (pdf?.url) URL.revokeObjectURL(pdf.url);
    };
  }, [pdf?.url]);

  const generate = useCallback(async (): Promise<GeneratedPdf | null> => {
    if (!invoice) {
      setError("Buat invoice dulu sebelum preview.");
      return null;
    }
    setBusy(true);
    setError(null);
    try {
      const kopBytes = await fetchKopBytes(kopUrl);
      const dp = sumPembayaran(pembayaran, "dp");
      const bytes = await buildInvoicePdf({
        kopBytes,
        nomor: invoice.nomor,
        tanggal: invoice.tanggal,
        kontraktorNama,
        proyek: alamatProyek || penawaranNama,
        nilai: Number(invoice.nilai),
        downpayment: dp,
        keterangan: invoice.keterangan,
        items: items.map((p) => ({
          keterangan: p.nama,
          ukuran: "",
          jumlah: 1,
          harga: Number(p.harga_jual) || 0,
        })),
      });
      const url = pdfBytesToBlobUrl(bytes);
      const next = { url, bytes };
      setPdf((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return next;
      });
      return next;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal membuat PDF");
      return null;
    } finally {
      setBusy(false);
    }
  }, [
    invoice,
    kopUrl,
    kontraktorNama,
    alamatProyek,
    penawaranNama,
    items,
    pembayaran,
  ]);

  async function ensurePdf() {
    return pdf ?? (await generate());
  }

  async function lockInvoice() {
    if (!invoice || locked) return;
    const dicetakAt = new Date().toISOString();
    const { data, error: err } = await supabase
      .from("invoice_penawaran")
      .update({ dicetak_at: dicetakAt, status: "terbit" })
      .eq("id", invoice.id)
      .select("*")
      .maybeSingle();
    if (err) setError(err.message);
    else if (data) onInvoiceChange(data);
  }

  async function handleDownloadPdf() {
    const doc = await ensurePdf();
    if (!doc || !invoice) return;
    const name = `${invoice.nomor || "invoice"}.pdf`.replace(/[^\w.-]+/g, "_");
    downloadPdfBytes(doc.bytes, name);
  }

  async function handlePrintToPrinter(alsoLock: boolean) {
    if (!invoice) return;
    if (alsoLock && locked) return;

    if (alsoLock) {
      const ok = window.confirm(
        "Cetak ke printer dan kunci dokumen?\n\nDialog print akan terbuka — pilih mesin printer Anda (bukan hanya Save as PDF bila ingin kertas).\nSetelah ini invoice terkunci; cetak ulang butuh sandi pemilik.",
      );
      if (!ok) return;
    }

    const doc = await ensurePdf();
    if (!doc) return;

    try {
      await openPrinterDialog(doc.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal membuka dialog print");
      return;
    }

    if (alsoLock) await lockInvoice();
  }

  async function unlock() {
    if (!invoice) return;
    const { data, error: err } = await supabase
      .from("invoice_penawaran")
      .update({ dicetak_at: null })
      .eq("id", invoice.id)
      .select("*")
      .maybeSingle();
    if (err) setError(err.message);
    else if (data) onInvoiceChange(data);
  }

  if (!invoice) {
    return (
      <p className="mt-4 text-sm text-slate-600">
        Simpan invoice dulu untuk preview & cetak A4.
      </p>
    );
  }

  return (
    <div className="mt-6 border-t border-slate-200 pt-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="font-semibold text-black">Preview & cetak A4</h4>
          <p className="mt-1 text-sm text-slate-600">
            Digabung dengan{" "}
            <a href="/pengaturan/kop-invoice" className="underline">
              {kopUrl ? "kop surat" : "kop surat (belum diunggah)"}
            </a>
            . Bisa unduh file PDF atau cetak ke mesin printer. Cetak & kunci
            hanya sekali; ulang butuh sandi pemilik.
          </p>
        </div>
        {locked && invoice.dicetak_at ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-sm text-black">
            Terkunci · dicetak {formatDate(invoice.dicetak_at.slice(0, 10))}
          </p>
        ) : null}
      </div>

      {error ? (
        <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-black">
          {error}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void generate()}
          className="rounded-xl border border-slate-900 bg-slate-200 px-4 py-2 text-sm text-black disabled:opacity-60"
        >
          {busy ? "Menyiapkan…" : "Preview PDF"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleDownloadPdf()}
          className="rounded-xl border border-slate-900 bg-white px-4 py-2 text-sm text-black disabled:opacity-60"
        >
          Unduh PDF
        </button>
        {!locked ? (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePrintToPrinter(false)}
              className="rounded-xl border border-slate-900 bg-slate-100 px-4 py-2 text-sm text-black disabled:opacity-60"
            >
              Cetak ke printer
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePrintToPrinter(true)}
              className="rounded-xl border border-slate-900 bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-60"
            >
              Cetak ke printer & kunci
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => runProtected(() => void unlock())}
            className="rounded-xl border border-amber-700 bg-amber-100 px-4 py-2 text-sm text-black"
          >
            Buka kunci cetak (pemilik)
          </button>
        )}
      </div>

      <p className="mt-2 text-xs text-slate-600">
        Di dialog print: pilih nama printer Anda untuk kertas, atau “Save as
        PDF” / “Microsoft Print to PDF” bila hanya ingin file.
      </p>

      {pdf?.url ? (
        <iframe
          title={`Preview invoice ${invoice.nomor}`}
          src={pdf.url}
          className="mt-4 h-[70vh] w-full rounded-xl border border-slate-300 bg-white"
        />
      ) : null}
    </div>
  );
}
