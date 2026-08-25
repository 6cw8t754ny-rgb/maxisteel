import { AppShell } from "@/components/app-shell";
import { DokumenList } from "@/components/dokumen/dokumen-list";
import {
  labelJenisInvoice,
  labelStatusInvoice,
  type DokumenListRow,
} from "@/lib/dokumen-list";
import { formatCurrency, formatDate } from "@/lib/format";
import {
  labelStatusPoBahan,
  labelStatusSuratJalan,
  nomorUrutCicilanInvoice,
} from "@/lib/penawaran";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function isMissingRelationError(message: string) {
  const lower = message.toLowerCase();
  return (
    lower.includes("does not exist") ||
    lower.includes("could not find the table") ||
    lower.includes("schema cache")
  );
}

export default async function DokumenPage() {
  const supabase = createSupabaseServerClient();

  const [invoiceRes, sjRes, poRes, penawaranRes, lokasiRes, kontraktorRes] =
    await Promise.all([
      supabase
        .from("invoice_penawaran")
        .select(
          "id, penawaran_id, nomor, tanggal, status, jenis, nilai, created_at, pdf_dibuat_at, dicetak_at",
        )
        .order("tanggal", { ascending: false }),
      supabase
        .from("surat_jalan")
        .select(
          "id, penawaran_id, nomor, tanggal, status, penerima, pdf_dibuat_at, dicetak_at",
        )
        .order("tanggal", { ascending: false }),
      supabase
        .from("po_bahan")
        .select(
          "id, nomor, tanggal, status, supplier, pdf_dibuat_at, dicetak_at",
        )
        .order("tanggal", { ascending: false }),
      supabase.from("penawaran").select("id, lokasi_id, nomor, nama"),
      supabase.from("lokasi").select("id, alamat, kontraktor_id"),
      supabase.from("kontraktor").select("id, nama"),
    ]);

  const errors = [
    invoiceRes.error,
    sjRes.error,
    poRes.error && !isMissingRelationError(poRes.error.message)
      ? poRes.error
      : null,
    penawaranRes.error,
    lokasiRes.error,
    kontraktorRes.error,
  ].filter(Boolean);

  const penawaranMap = Object.fromEntries(
    (penawaranRes.data ?? []).map((p) => [p.id, p]),
  );
  const lokasiMap = Object.fromEntries(
    (lokasiRes.data ?? []).map((l) => [l.id, l]),
  );
  const kontraktorMap = Object.fromEntries(
    (kontraktorRes.data ?? []).map((k) => [k.id, k.nama]),
  );

  function ctx(penawaranId: string) {
    const p = penawaranMap[penawaranId];
    const lokasi = p ? lokasiMap[p.lokasi_id] : undefined;
    return {
      penawaranId,
      penawaranNomor: p?.nomor ?? "—",
      penawaranNama: p?.nama ?? "",
      lokasiId: p?.lokasi_id ?? "",
      alamat: lokasi?.alamat ?? "—",
      kontraktorNama: lokasi
        ? (kontraktorMap[lokasi.kontraktor_id] ?? "—")
        : "—",
    };
  }

  const rows: DokumenListRow[] = [];

  for (const inv of invoiceRes.data ?? []) {
    const c = ctx(inv.penawaran_id);
    const peers = (invoiceRes.data ?? []).filter(
      (x) => x.penawaran_id === inv.penawaran_id,
    );
    const urutan = nomorUrutCicilanInvoice(peers, inv.id);
    rows.push({
      id: inv.id,
      jenis: "invoice",
      nomor: inv.nomor,
      tanggal: inv.tanggal,
      status: inv.status,
      statusLabel: labelStatusInvoice(inv.status),
      detail: `${labelJenisInvoice(inv.jenis, urutan)} · masuk ${formatDate(inv.tanggal)} · ${formatCurrency(Number(inv.nilai) || 0)}`,
      ...c,
      pdfDibuat: Boolean(inv.pdf_dibuat_at),
      dicetak: Boolean(inv.dicetak_at),
    });
  }

  for (const sj of sjRes.data ?? []) {
    const c = ctx(sj.penawaran_id);
    rows.push({
      id: sj.id,
      jenis: "surat_jalan",
      nomor: sj.nomor,
      tanggal: sj.tanggal,
      status: sj.status,
      statusLabel: labelStatusSuratJalan(sj.status),
      detail: sj.penerima?.trim() ? `Penerima: ${sj.penerima}` : "—",
      ...c,
      pdfDibuat: Boolean(sj.pdf_dibuat_at),
      dicetak: Boolean(sj.dicetak_at),
    });
  }

  if (!poRes.error || isMissingRelationError(poRes.error.message)) {
    for (const po of poRes.data ?? []) {
      rows.push({
        id: po.id,
        jenis: "po_bahan",
        nomor: po.nomor,
        tanggal: po.tanggal,
        status: po.status,
        statusLabel: labelStatusPoBahan(po.status),
        detail: po.supplier?.trim() ? `Supplier: ${po.supplier}` : "—",
        penawaranId: "",
        penawaranNomor: "Stock Inventory",
        penawaranNama: "",
        lokasiId: "",
        alamat: "Gudang",
        kontraktorNama: "—",
        pdfDibuat: Boolean(po.pdf_dibuat_at),
        dicetak: Boolean(po.dicetak_at),
      });
    }
  }

  rows.sort((a, b) => {
    if (a.tanggal === b.tanggal) return b.nomor.localeCompare(a.nomor);
    return b.tanggal.localeCompare(a.tanggal);
  });

  const errMsg = errors[0]?.message ?? null;

  return (
    <AppShell
      title="Dokumen"
      description="Cek semua Invoice, Surat Jalan, dan PO Bahan yang sudah dibuat."
    >
      {errMsg ? (
        <p className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-black">
          {errMsg}
        </p>
      ) : null}
      <DokumenList initialRows={rows} />
      <p className="mt-4 text-xs text-slate-500">
        Total {rows.length} dokumen
        {rows.length
          ? ` · Invoice ${rows.filter((r) => r.jenis === "invoice").length}, Surat Jalan ${rows.filter((r) => r.jenis === "surat_jalan").length}, PO ${rows.filter((r) => r.jenis === "po_bahan").length}`
          : ""}
        . Tombol Buka Modal untuk invoice/SJ; PO Bahan kelola di Stock Inventory.
      </p>
    </AppShell>
  );
}
