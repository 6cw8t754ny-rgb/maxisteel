export type DokumenJenis = "invoice" | "surat_jalan" | "po_bahan";

export type DokumenListRow = {
  id: string;
  jenis: DokumenJenis;
  nomor: string;
  tanggal: string;
  status: string;
  statusLabel: string;
  detail: string;
  penawaranId: string;
  penawaranNomor: string;
  penawaranNama: string;
  lokasiId: string;
  alamat: string;
  kontraktorNama: string;
  pdfDibuat: boolean;
  dicetak: boolean;
};

export function labelJenisDokumen(jenis: DokumenJenis): string {
  if (jenis === "invoice") return "Invoice";
  if (jenis === "surat_jalan") return "Surat Jalan";
  return "PO Bahan";
}

export function labelStatusInvoice(status: string): string {
  return status === "terbit" ? "Terbit" : "Draft";
}

export { formatDate } from "@/lib/format";
export { labelJenisInvoice } from "@/lib/penawaran";
