import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

import { formatNumberId } from "@/lib/format";

/**
 * Layout meniru Excel "Surat Jalan.xlsx" — untuk Epson LX310 + kertas NCR.
 * Kertas continuous NCR 9.5" (lebar pin) × 11" (tinggi form).
 * MediaBox harus 9.5" lebar — jangan landscape 11" (lebih lebar dari kertas → cetak acak).
 */

/** NCR 9.5"×11" sesuai arah kertas di LX310 (pin kiri–kanan). */
const PAGE_W = 9.5 * 72; // 684
const PAGE_H = 11 * 72; // 792
const MARGIN_X = 36;
const BLACK = rgb(0, 0, 0);
const GRID = rgb(0, 0, 0);

const BULAN_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

export type SuratJalanPdfItem = {
  namaBarang: string;
  ukuran?: string;
  jumlah: number;
};

export type SuratJalanPdfInput = {
  nomor: string;
  tanggal: string;
  kepadaYth: string;
  items: SuratJalanPdfItem[];
  tandaTerimaNama?: string;
  pengirimNama?: string;
  pemeriksaNama?: string;
  hormatKamiNama?: string;
  perusahaan?: string;
  kotaPerusahaan?: string;
};

function toWinAnsi(text: string) {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[·•]/g, " - ")
    .replace(/[—–−]/g, "-")
    .replace(/…/g, "...")
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, "");
}

function formatNomorDisplay(nomor: string) {
  const raw = String(nomor || "").trim();
  const m = /^(INV|SJ)(\d{2})(\d{2})(\d{3})$/i.exec(raw);
  if (m) return `${m[1].toUpperCase()} ${m[2]}${m[3]} ${m[4]}`;
  return raw;
}

function formatTanggalId(tanggalISO: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(tanggalISO.trim());
  if (!m) return "-";
  const day = String(Number(m[3]));
  const month = BULAN_ID[Number(m[2]) - 1] ?? m[2];
  return `${day} ${month} ${m[1]}`;
}

function textWidth(font: PDFFont, text: string, size: number) {
  return font.widthOfTextAtSize(toWinAnsi(text), size);
}

function drawText(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  font: PDFFont,
  size: number,
) {
  const t = toWinAnsi(text);
  if (!t) return;
  page.drawText(t, { x, y, size, font, color: BLACK });
}

function drawCentered(
  page: PDFPage,
  text: string,
  centerX: number,
  y: number,
  font: PDFFont,
  size: number,
) {
  const t = toWinAnsi(text);
  const w = textWidth(font, t, size);
  drawText(page, t, centerX - w / 2, y, font, size);
}

function truncate(font: PDFFont, text: string, size: number, maxWidth: number) {
  const raw = toWinAnsi(text);
  if (textWidth(font, raw, size) <= maxWidth) return raw;
  let t = raw;
  while (t.length > 1 && textWidth(font, `${t}...`, size) > maxWidth) {
    t = t.slice(0, -1);
  }
  return `${t}...`;
}

function drawRect(
  page: PDFPage,
  x: number,
  yBottom: number,
  w: number,
  h: number,
  lineW = 1.5,
) {
  page.drawRectangle({
    x,
    y: yBottom,
    width: w,
    height: h,
    borderColor: GRID,
    borderWidth: lineW,
  });
}

function drawVLine(
  page: PDFPage,
  x: number,
  yBottom: number,
  yTop: number,
  lineW = 1,
) {
  page.drawLine({
    start: { x, y: yBottom },
    end: { x, y: yTop },
    thickness: lineW,
    color: GRID,
  });
}

function drawHLine(
  page: PDFPage,
  x1: number,
  x2: number,
  y: number,
  lineW = 1,
) {
  page.drawLine({
    start: { x: x1, y },
    end: { x: x2, y },
    thickness: lineW,
    color: GRID,
  });
}

/** Nama barang di PDF: Item + ukuran (jika ada) — kolom Excel hanya "Nama Barang". */
function namaBarangDisplay(item: SuratJalanPdfItem) {
  const nama = (item.namaBarang || "").trim();
  const ukuran = (item.ukuran || "").trim();
  if (nama && ukuran) return `${nama} (${ukuran})`;
  return nama || ukuran || "";
}

export async function buildSuratJalanPdf(
  input: SuratJalanPdfInput,
): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const page = out.addPage([PAGE_W, PAGE_H]);
  // Helvetica ≈ Calibri/Arial di contoh Excel (bukan DINPro + tracking)
  const font = await out.embedFont(StandardFonts.Helvetica);
  const fontBold = await out.embedFont(StandardFonts.HelveticaBold);

  const perusahaan = input.perusahaan ?? "Maxi STEEL";
  const kota = input.kotaPerusahaan ?? "BANDUNG";
  const kepada = input.kepadaYth?.trim() || "Bapak / Ibu";

  const rightX = PAGE_W * 0.58;
  let y = PAGE_H - 32;

  // Row 1 — judul tengah + garis tipis di bawah (seperti Excel)
  drawCentered(page, "SURAT JALAN / TANDA TERIMA", PAGE_W / 2, y, fontBold, 12);
  y -= 6;
  drawHLine(page, MARGIN_X, PAGE_W - MARGIN_X, y, 0.8);
  y -= 18;

  // Row 2-4 — brand kiri, Kepada Yth kanan
  drawText(page, perusahaan, MARGIN_X, y, fontBold, 14);
  drawText(page, "Kepada Yth :", rightX, y, font, 11);
  y -= 16;
  drawText(page, kota, MARGIN_X, y, fontBold, 11);
  drawText(
    page,
    truncate(font, kepada, 11, PAGE_W - MARGIN_X - rightX),
    rightX,
    y,
    font,
    11,
  );
  y -= 28;

  // Row 6-7 — No. Surat Jalan :  / Tanggal :
  // Format Excel: label | : | nilai
  const colonX = MARGIN_X + 100;
  const valueX = colonX + 14;
  drawText(page, "No. Surat Jalan", MARGIN_X, y, font, 11);
  drawText(page, ":", colonX, y, font, 11);
  drawText(page, formatNomorDisplay(input.nomor), valueX, y, font, 11);
  y -= 16;
  drawText(page, "Tanggal", MARGIN_X, y, font, 11);
  drawText(page, ":", colonX, y, font, 11);
  drawText(page, formatTanggalId(input.tanggal), valueX, y, font, 11);
  y -= 20;

  // Tabel Excel: No | Jumlah | Nama Barang (3 kolom saja)
  const tableX = MARGIN_X;
  const tableW = PAGE_W - MARGIN_X * 2;
  const colNoW = 40;
  const colJmlW = 72;
  const colNamaW = tableW - colNoW - colJmlW;
  const headerH = 20;
  const rowH = 20;
  const bodyRows = 9;
  const tableH = headerH + bodyRows * rowH;
  const tableTop = y;
  const tableBottom = y - tableH;

  drawRect(page, tableX, tableBottom, tableW, tableH, 1.8);
  const xJml = tableX + colNoW;
  const xNama = xJml + colJmlW;
  drawVLine(page, xJml, tableBottom, tableTop, 1.2);
  drawVLine(page, xNama, tableBottom, tableTop, 1.2);
  drawHLine(page, tableX, tableX + tableW, tableTop - headerH, 1.2);

  const headerTextY = tableTop - headerH + 6;
  drawCentered(page, "No", tableX + colNoW / 2, headerTextY, fontBold, 10);
  drawCentered(page, "Jumlah", xJml + colJmlW / 2, headerTextY, fontBold, 10);
  drawCentered(page, "Nama Barang", xNama + colNamaW / 2, headerTextY, fontBold, 10);

  const items = input.items.slice(0, bodyRows);
  for (let i = 0; i < bodyRows; i++) {
    const rowTop = tableTop - headerH - i * rowH;
    const rowBottom = rowTop - rowH;
    if (i < bodyRows - 1) {
      drawHLine(page, tableX, tableX + tableW, rowBottom, 0.8);
    }
    const item = items[i];
    if (!item) continue;
    const textY = rowBottom + 6;
    drawCentered(page, String(i + 1), tableX + colNoW / 2, textY, font, 10);
    const jml = formatNumberId(item.jumlah) || String(item.jumlah || "");
    drawCentered(page, jml, xJml + colJmlW / 2, textY, font, 10);
    drawText(
      page,
      truncate(font, namaBarangDisplay(item), 10, colNamaW - 12),
      xNama + 6,
      textY,
      font,
      10,
    );
  }

  // Footer TTD — kurung lebar agar muat nama (~18–22 karakter)
  y = tableBottom - 26;
  const sigLabels = ["Tanda Terima", "Pengirim", "Pemeriksa", "Hormat Kami"];
  const sigNames = [
    input.tandaTerimaNama?.trim() || "",
    input.pengirimNama?.trim() || "",
    input.pemeriksaNama?.trim() || "",
    input.hormatKamiNama?.trim() || "",
  ];
  const sigW = tableW / 4;
  const emptyParen = `(${" ".repeat(22)})`;
  for (let i = 0; i < 4; i++) {
    const cx = tableX + sigW * i + sigW / 2;
    drawCentered(page, sigLabels[i], cx, y, font, 10);
    const name = sigNames[i];
    const nameDisplay = name
      ? `( ${truncate(font, name, 9, sigW - 16)} )`
      : emptyParen;
    drawCentered(page, nameDisplay, cx, y - 40, font, 9);
  }

  return out.save();
}

export function suratJalanPdfFilename(nomor: string) {
  const base = (nomor || "SJ").replace(/[^\w.-]+/g, "");
  return `${base}.pdf`;
}

export function pdfBytesToBlobUrl(bytes: Uint8Array): string {
  const copy = Uint8Array.from(bytes);
  const blob = new Blob([copy], { type: "application/pdf" });
  return URL.createObjectURL(blob);
}
