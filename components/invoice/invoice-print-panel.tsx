"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import type {
  InvoicePenawaran,
  PembayaranPenawaran,
} from "@/lib/database.types";
import { formatDate } from "@/lib/format";
import {
  buildInvoicePdf,
  pdfBytesToBlobUrl,
  type InvoicePdfItem,
} from "@/lib/invoice-pdf";
import { sumPembayaran } from "@/lib/penawaran";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = {
  penawaranId: string;
  penawaranNomor: string;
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

/** Nama file PDF = nomor invoice saja, mis. INV2608001.pdf */
function invoicePdfFilename(nomor: string) {
  const base = (nomor || "INV").replace(/[^\w.-]+/g, "");
  return `${base}.pdf`;
}

async function openPrinterDialog(pdfUrl: string): Promise<void> {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("title", "Cetak invoice A4");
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
          /* user print manual */
        }
      }, 800);
    } else {
      throw new Error(
        "Popup diblokir. Izinkan popup, lalu coba lagi — atau buat file PDF dulu.",
      );
    }
  }

  setTimeout(() => iframe.remove(), 120_000);
}

export function InvoicePrintPanel({
  penawaranId,
  penawaranNomor,
  invoice,
  penawaranNama,
  kontraktorNama,
  alamatProyek,
  onInvoiceChange,
}: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const { runProtected } = useEditAuth();
  const [kopUrl, setKopUrl] = useState("");
  const [lineItems, setLineItems] = useState<InvoicePdfItem[]>([]);
  const [pembayaran, setPembayaran] = useState<PembayaranPenawaran[]>([]);
  const [sjNomor, setSjNomor] = useState<string>("");
  const [pdf, setPdf] = useState<GeneratedPdf | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pdfLocked = Boolean(invoice?.pdf_dibuat_at);
  const printLocked = Boolean(invoice?.dicetak_at);

  useEffect(() => {
    void (async () => {
      const [kopRes, bayarRes] = await Promise.all([
        supabase
          .from("pengaturan_dokumen")
          .select("kop_invoice_url")
          .eq("id", 1)
          .maybeSingle(),
        supabase
          .from("pembayaran_penawaran")
          .select("*")
          .eq("penawaran_id", penawaranId),
      ]);
      setKopUrl(kopRes.data?.kop_invoice_url ?? "");
      setPembayaran(bayarRes.data ?? []);
    })();
  }, [supabase, penawaranId]);

  useEffect(() => {
    if (!invoice) {
      setLineItems([]);
      setSjNomor("");
      return;
    }

    void (async () => {
      if (invoice.sumber === "surat_jalan" && invoice.surat_jalan_id) {
        const [sjRes, itemRes] = await Promise.all([
          supabase
            .from("surat_jalan")
            .select("nomor")
            .eq("id", invoice.surat_jalan_id)
            .maybeSingle(),
          supabase
            .from("surat_jalan_item")
            .select("uraian, ukuran, qty, pekerjaan_id")
            .eq("surat_jalan_id", invoice.surat_jalan_id)
            .order("created_at", { ascending: true }),
        ]);
        setSjNomor(sjRes.data?.nomor ?? "");

        const rows = itemRes.data ?? [];
        const pekerjaanIds = rows
          .map((r) => r.pekerjaan_id)
          .filter((id): id is string => Boolean(id));
        const hargaById = new Map<string, number>();
        if (pekerjaanIds.length > 0) {
          const { data: pk } = await supabase
            .from("pekerjaan")
            .select("id, nama, harga_jual")
            .in("id", pekerjaanIds);
          for (const p of pk ?? []) {
            hargaById.set(p.id, Number(p.harga_jual) || 0);
          }
        }

        setLineItems(
          rows.map((r) => ({
            keterangan: r.uraian || "Item",
            ukuran: r.ukuran || "",
            jumlah: Number(r.qty) || 1,
            harga: r.pekerjaan_id ? hargaById.get(r.pekerjaan_id) ?? 0 : 0,
          })),
        );
        return;
      }

      setSjNomor("");
      const { data: pk } = await supabase
        .from("pekerjaan")
        .select("nama, harga_jual")
        .eq("penawaran_id", penawaranId)
        .order("created_at", { ascending: true });
      setLineItems(
        (pk ?? []).map((p) => ({
          keterangan: p.nama,
          ukuran: "",
          jumlah: 1,
          harga: Number(p.harga_jual) || 0,
        })),
      );
    })();
  }, [supabase, penawaranId, invoice]);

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
      const fromSj = invoice.sumber === "surat_jalan";
      // Hanya nama/alamat proyek — jangan gabung teks Penawaran di baris yang sama
      const proyekOnly = (alamatProyek || penawaranNama || "")
        .replace(/\s*[?·•]\s*Penawaran\b.*/i, "")
        .replace(/\s*[?·•]\s*Surat Jalan\b.*/i, "")
        .replace(/\s*[?·•]\s*SJ\b.*/i, "")
        .trim();
      const bytes = await buildInvoicePdf({
        kopBytes,
        nomor: invoice.nomor,
        tanggal: invoice.tanggal,
        kontraktorNama,
        proyek: proyekOnly,
        penawaranLabel: fromSj ? "Surat Jalan" : "Penawaran",
        penawaran: fromSj ? sjNomor || "-" : penawaranNomor || "-",
        nilai: Number(invoice.nilai),
        downpayment: dp,
        keterangan: invoice.keterangan,
        items: lineItems,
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
    penawaranNomor,
    sjNomor,
    lineItems,
    pembayaran,
  ]);

  async function ensurePdf() {
    return pdf ?? (await generate());
  }

  /** Buat & unduh file PDF sekali — nama = nomor invoice.pdf */
  async function handleBuatPdfSekali() {
    if (!invoice || pdfLocked) return;
    const ok = window.confirm(
      `Buat file PDF sekali dengan nama ${invoicePdfFilename(invoice.nomor)}?\n\nSetelah ini tombol Buat PDF terkunci. Preview tetap bisa dibuka. Cetak ulang PDF butuh sandi pemilik.`,
    );
    if (!ok) return;

    const doc = await ensurePdf();
    if (!doc) return;

    downloadPdfBytes(doc.bytes, invoicePdfFilename(invoice.nomor));

    const { data, error: err } = await supabase
      .from("invoice_penawaran")
      .update({
        pdf_dibuat_at: new Date().toISOString(),
        status: "terbit",
      })
      .eq("id", invoice.id)
      .select("*")
      .maybeSingle();
    if (err) setError(err.message);
    else if (data) onInvoiceChange(data);
  }

  async function handleCetakA4Sekali() {
    if (!invoice || printLocked) return;
    const ok = window.confirm(
      "Cetak invoice A4 sekali ke printer?\n\nDi dialog print pilih Brother HL-T4000DW atau HP Deskjet 2130, kertas A4, skala 100% / Actual size.\nSetelah ini cetak terkunci; ulang butuh sandi pemilik. Preview tetap bisa dilihat.",
    );
    if (!ok) return;

    const doc = await ensurePdf();
    if (!doc) return;

    try {
      await openPrinterDialog(doc.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal membuka dialog print");
      return;
    }

    const { data, error: err } = await supabase
      .from("invoice_penawaran")
      .update({
        dicetak_at: new Date().toISOString(),
        status: "terbit",
      })
      .eq("id", invoice.id)
      .select("*")
      .maybeSingle();
    if (err) setError(err.message);
    else if (data) onInvoiceChange(data);
  }

  async function unlockPdf() {
    if (!invoice) return;
    const { data, error: err } = await supabase
      .from("invoice_penawaran")
      .update({ pdf_dibuat_at: null })
      .eq("id", invoice.id)
      .select("*")
      .maybeSingle();
    if (err) setError(err.message);
    else if (data) onInvoiceChange(data);
  }

  async function unlockPrint() {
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
        Simpan invoice dulu untuk preview, buat PDF, dan cetak A4.
      </p>
    );
  }

  return (
    <div className="mt-6 border-t border-slate-200 pt-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="font-semibold text-black">Preview · PDF · Cetak A4</h4>
          <p className="mt-1 text-sm text-slate-600">
            Digabung dengan{" "}
            <a href="/pengaturan/kop-invoice" className="underline">
              {kopUrl ? "kop surat" : "kop surat (belum diunggah)"}
            </a>
            . Preview bebas. File PDF &amp; cetak printer masing-masing{" "}
            <strong>1×</strong>.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          {pdfLocked && invoice.pdf_dibuat_at ? (
            <span className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-black">
              PDF · {formatDate(invoice.pdf_dibuat_at.slice(0, 10))}
            </span>
          ) : null}
          {printLocked && invoice.dicetak_at ? (
            <span className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-black">
              Cetak · {formatDate(invoice.dicetak_at.slice(0, 10))}
            </span>
          ) : null}
        </div>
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
          {busy ? "Menyiapkan…" : "Preview"}
        </button>

        {!pdfLocked ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleBuatPdfSekali()}
            className="rounded-xl border border-slate-900 bg-white px-4 py-2 text-sm text-black disabled:opacity-60"
          >
            Buat PDF (1×) · {invoicePdfFilename(invoice.nomor)}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => runProtected(() => void unlockPdf())}
            className="rounded-xl border border-amber-700 bg-amber-100 px-4 py-2 text-sm text-black"
          >
            Buka kunci PDF (pemilik)
          </button>
        )}

        {!printLocked ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleCetakA4Sekali()}
            className="rounded-xl border border-slate-900 bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-60"
          >
            Cetak A4 (1×)
          </button>
        ) : (
          <button
            type="button"
            onClick={() => runProtected(() => void unlockPrint())}
            className="rounded-xl border border-amber-700 bg-amber-100 px-4 py-2 text-sm text-black"
          >
            Buka kunci cetak (pemilik)
          </button>
        )}
      </div>

      <p className="mt-2 text-xs text-slate-600">
        Cetak: pilih printer Brother HL-T4000DW atau HP Deskjet 2130 · kertas A4
        · skala 100% / Actual size. Jangan pilih “Save as PDF” di dialog print
        bila ingin kertas (pakai tombol Buat PDF untuk file).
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
