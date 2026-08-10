import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

import { formatCurrency, formatNumberId } from "@/lib/format";

const DINPRO_REGULAR_URL = "/fonts/DINPro.otf";
const DINPRO_BOLD_URL = "/fonts/DINPro-Bold.otf";

async function fetchFontBytes(url: string): Promise<Uint8Array | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return new Uint8Array(await res.arrayBuffer());
  } catch {
    return null;
  }
}

/** Muat DINPro Regular + Bold; fallback Helvetica bila file tidak ada. */
async function embedInvoiceFonts(doc: PDFDocument): Promise<{
  font: PDFFont;
  fontBold: PDFFont;
}> {
  doc.registerFontkit(fontkit);
  const [regular, bold] = await Promise.all([
    fetchFontBytes(DINPRO_REGULAR_URL),
    fetchFontBytes(DINPRO_BOLD_URL),
  ]);
  if (regular && bold) {
    return {
      font: await doc.embedFont(regular, { subset: true }),
      fontBold: await doc.embedFont(bold, { subset: true }),
    };
  }
  return {
    font: await doc.embedFont(StandardFonts.Helvetica),
    fontBold: await doc.embedFont(StandardFonts.HelveticaBold),
  };
}

export type InvoicePdfItem = {
  keterangan: string;
  ukuran?: string;
  jumlah?: number;
  harga: number;
};

export type InvoicePdfInput = {
  /** Bytes PDF kop surat; jika kosong, halaman putih A4 + teks MAXISTEEL kanan atas. */
  kopBytes: ArrayBuffer | Uint8Array | null;
  nomor: string;
  tanggal: string;
  kontraktorNama: string;
  proyek: string;
  /** Baris di bawah Proyek (nomor penawaran / surat jalan). */
  penawaran?: string;
  /** Label baris penawaran; default "Penawaran". */
  penawaranLabel?: string;
  nilai: number;
  downpayment: number;
  keterangan: string;
  items: InvoicePdfItem[];
  /** Offset konten dari atas halaman (pt). Default lebih longgar agar tidak menabrak kop. */
  contentTopPt?: number;
  kota?: string;
  bankLines?: string[];
  penandatangan?: string;
};

const A4_W = 595.28;
const A4_H = 841.89;
const MARGIN_X = 48;
const MARGIN_BOTTOM = 48;
const BLACK = rgb(0.08, 0.08, 0.08);
const MUTED = rgb(0.25, 0.25, 0.25);
const GRID = rgb(0.45, 0.45, 0.45);
const PAD = 7; // padding dalam sel
/** Tracking antar huruf (pt) — DINPro agak rapat, sedikit dilonggarkan agar enak dibaca. */
const CHAR_SPACING = 0.45;
/** Tracking ekstra untuk angka / kode nomor (digit DINPro cenderung rapat). */
const CHAR_SPACING_NUM = 0.9;

/** INV2608001 → "INV 2608 001" (hanya tampilan PDF). */
function formatNomorDisplay(nomor: string) {
  const raw = String(nomor || "").trim();
  const m = /^(INV|SJ)(\d{2})(\d{2})(\d{3})$/i.exec(raw);
  if (m) return `${m[1].toUpperCase()} ${m[2]}${m[3]} ${m[4]}`;
  // Pola lain: huruf + angka → sisip spasi
  const m2 = /^([A-Za-z]+)[-_]?(\d+)$/.exec(raw);
  if (m2) return `${m2[1].toUpperCase()} ${m2[2]}`;
  return raw;
}

function spacingFor(text: string) {
  const t = toWinAnsi(text);
  if (!t) return CHAR_SPACING;
  const digits = (t.match(/\d/g) || []).length;
  // Kode dokumen / angka murni / nilai uang → tracking lebih longgar
  if (digits >= 3) return CHAR_SPACING_NUM;
  if (/^(INV|SJ)\b/i.test(t)) return CHAR_SPACING_NUM;
  return CHAR_SPACING;
}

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

/** Contoh: Bandung, 10 Agustus 2026 — pakai tanggal hari invoice dibuat. */
function tanggalBandung(tanggalISO: string, kota: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(tanggalISO.trim());
  if (!m) {
    const m2 = /^(\d{4})-(\d{2})/.exec(tanggalISO.trim());
    if (!m2) return `${kota}, -`;
    const month = BULAN_ID[Number(m2[2]) - 1] ?? m2[2];
    return `${kota}, ${month} ${m2[1]}`;
  }
  const day = String(Number(m[3]));
  const month = BULAN_ID[Number(m[2]) - 1] ?? m[2];
  return `${kota}, ${day} ${month} ${m[1]}`;
}

function toWinAnsi(text: string) {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[·•]/g, " - ")
    .replace(/[—–−]/g, "-")
    .replace(/…/g, "...")
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, "");
}

/** Lebar teks termasuk character spacing (tracking). */
function textWidth(
  font: PDFFont,
  text: string,
  size: number,
  charSpacing?: number,
) {
  const t = toWinAnsi(text);
  if (!t) return 0;
  const spacing = charSpacing ?? spacingFor(t);
  return font.widthOfTextAtSize(t, size) + Math.max(0, t.length - 1) * spacing;
}

/** Gambar teks dengan tracking antar huruf agar tidak saling bertabrakan. */
function drawText(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  font: PDFFont,
  size: number,
  color = BLACK,
  charSpacing?: number,
) {
  const t = toWinAnsi(text);
  if (!t) return;
  const spacing = charSpacing ?? spacingFor(t);
  let cx = x;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    page.drawText(ch, { x: cx, y, size, font, color });
    cx += font.widthOfTextAtSize(ch, size) + spacing;
  }
}

function drawRight(
  page: PDFPage,
  text: string,
  right: number,
  y: number,
  font: PDFFont,
  size: number,
  color = BLACK,
  charSpacing?: number,
) {
  const t = toWinAnsi(text);
  if (!t) return;
  const spacing = charSpacing ?? spacingFor(t);
  const w = textWidth(font, t, size, spacing);
  drawText(page, t, right - w, y, font, size, color, spacing);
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

/** Pecah teks jadi maksimal maxLines baris (wrap sederhana). */
function wrapLines(
  font: PDFFont,
  text: string,
  size: number,
  maxWidth: number,
  maxLines: number,
): string[] {
  const raw = toWinAnsi(text).trim();
  if (!raw) return [];
  const words = raw.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (textWidth(font, next, size) <= maxWidth) {
      cur = next;
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines) {
    const last = lines[maxLines - 1];
    const rest = words.slice(words.indexOf(cur.split(" ").pop() || "") + 1);
    if (rest.length || textWidth(font, last, size) > maxWidth) {
      lines[maxLines - 1] = truncate(font, last, size, maxWidth);
    }
  }
  return lines;
}

function drawCellBorder(
  page: PDFPage,
  x: number,
  yBottom: number,
  w: number,
  h: number,
) {
  page.drawRectangle({
    x,
    y: yBottom,
    width: w,
    height: h,
    borderColor: GRID,
    borderWidth: 0.7,
  });
}

/** Baseline teks di tengah vertikal sel (Helvetica ≈ 0.7×size ascent). */
function cellTextY(yBottom: number, rowH: number, size: number) {
  return yBottom + (rowH - size * 0.72) / 2;
}

/**
 * Layout A4 proporsional — spasi antar blok jelas, teks tidak menabrak grid/kop.
 */
export async function buildInvoicePdf(input: InvoicePdfInput): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  let page: PDFPage;
  let hasKop = false;

  if (input.kopBytes && (input.kopBytes as ArrayBuffer).byteLength !== 0) {
    const bytes =
      input.kopBytes instanceof Uint8Array
        ? input.kopBytes
        : new Uint8Array(input.kopBytes);
    try {
      const kopDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const [embedded] = await out.copyPages(kopDoc, [0]);
      page = out.addPage(embedded);
      hasKop = true;
    } catch {
      page = out.addPage([A4_W, A4_H]);
    }
  } else {
    page = out.addPage([A4_W, A4_H]);
  }

  const { width, height } = page.getSize();
  const { font, fontBold } = await embedInvoiceFonts(out);

  const kota = input.kota ?? "Bandung";
  const penandatangan = input.penandatangan ?? "Edward Ivan Salim";
  const bankLines = input.bankLines ?? [
    "* Pembayaran dapat ditransfer melalui rek BCA a/n Edward Ivan Salim",
    "No. AC 8100 74 9999",
  ];

  // Ruang atas: lebih besar jika ada kop agar tidak tumpang tindih logo
  const contentTop =
    input.contentTopPt ??
    (hasKop ? Math.round((42 / 25.4) * 72) : Math.round((32 / 25.4) * 72));
  // Kolom kiri untuk meta; kanan disisakan untuk logo kop (~38% lebar)
  const metaMaxW = width * 0.55 - MARGIN_X;

  let y = height - contentTop;

  if (!hasKop) {
    drawRight(page, "MAXISTEEL", width - MARGIN_X, y + 4, fontBold, 15);
  }

  const metaSize = 10;
  const metaGap = 16; // jarak baris meta (enak dibaca)
  // Label terlebar "Penawaran" + tracking; sisakan gap ke ":"
  const labelW = 78;

  drawText(page, tanggalBandung(input.tanggal, kota), MARGIN_X, y, font, metaSize);
  y -= metaGap + 4;

  const penawaranLabel = input.penawaranLabel?.trim() || "Penawaran";
  // Bersihkan sisa pemisah lama (· / ?) agar tidak muncul di PDF
  const proyekClean = (input.proyek || "")
    .replace(/\s*[?·•]\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const penawaranClean = (input.penawaran || "").replace(/\s+/g, " ").trim();

  // Semua baris meta sejajar: Label : nilai
  const penawaranDisplay = formatNomorDisplay(penawaranClean) || penawaranClean;
  const metaRows: [string, string, boolean][] = [
    ["Hal", "Invoice", false],
    ["Nomor", formatNomorDisplay(input.nomor || ""), false],
    ["Proyek", proyekClean, true],
    [penawaranLabel, penawaranDisplay, true],
  ];
  for (const [label, value, allowWrap] of metaRows) {
    drawText(page, label, MARGIN_X, y, font, metaSize, MUTED);
    drawText(page, ":", MARGIN_X + labelW - 10, y, font, metaSize, MUTED);
    if (allowWrap) {
      const lines = wrapLines(font, value, metaSize, metaMaxW - labelW, 2);
      if (lines.length === 0) {
        y -= metaGap;
      } else {
        lines.forEach((line, i) => {
          drawText(page, line, MARGIN_X + labelW, y - i * metaGap, font, metaSize);
        });
        y -= metaGap * lines.length;
      }
    } else {
      const display = truncate(font, value, metaSize, metaMaxW - labelW);
      drawText(
        page,
        display,
        MARGIN_X + labelW,
        y,
        font,
        metaSize,
        BLACK,
        spacingFor(display),
      );
      y -= metaGap;
    }
  }

  y -= 18; // spasi sebelum alamat tujuan

  drawText(page, "Kepada Yth :", MARGIN_X, y, font, metaSize);
  y -= metaGap;
  drawText(
    page,
    truncate(font, input.kontraktorNama || "Bapak / Ibu", metaSize, metaMaxW),
    MARGIN_X,
    y,
    font,
    metaSize,
  );
  y -= metaGap;
  drawText(page, "di tempat", MARGIN_X, y, font, metaSize, MUTED);
  y -= 22;

  // —— Tabel ——
  const tableW = width - MARGIN_X * 2;
  // Proporsi kolom: keterangan lebar, angka cukup untuk Rp jutaan
  const widths = [
    tableW * 0.36, // Keterangan
    tableW * 0.14, // Ukuran
    tableW * 0.12, // Jumlah
    tableW * 0.18, // Harga
    tableW * 0.2, // Jumlah Harga
  ];
  const colX: number[] = [];
  {
    let x = MARGIN_X;
    for (const w of widths) {
      colX.push(x);
      x += w;
    }
  }
  const headers = ["Keterangan", "Ukuran", "Jumlah", "Harga", "Jumlah Harga"];
  const rowH = 24;
  const headerH = 26;
  const cellSize = 8.5;
  const headerSize = 8.5;

  // Pastikan ada ruang footer (~160pt)
  const footerReserve = 160;
  const minYTable = MARGIN_BOTTOM + footerReserve;

  // Header
  let headerBottom = y - headerH;
  for (let i = 0; i < widths.length; i++) {
    drawCellBorder(page, colX[i], headerBottom, widths[i], headerH);
  }
  const headerTextY = cellTextY(headerBottom, headerH, headerSize);
  headers.forEach((h, i) => {
    if (i >= 2) {
      drawRight(
        page,
        h,
        colX[i] + widths[i] - PAD,
        headerTextY,
        fontBold,
        headerSize,
      );
    } else {
      drawText(page, h, colX[i] + PAD, headerTextY, fontBold, headerSize);
    }
  });
  y = headerBottom;

  const items = input.items.length
    ? input.items
    : [{ keterangan: "", ukuran: "", jumlah: 0, harga: 0 }];

  const maxBodyRows = Math.max(
    1,
    Math.floor((y - minYTable) / rowH),
  );
  const bodyRows = Math.min(Math.max(items.length, 6), maxBodyRows);
  let sumJumlahHarga = 0;

  for (let i = 0; i < bodyRows; i++) {
    const bottom = y - rowH;
    for (let c = 0; c < widths.length; c++) {
      drawCellBorder(page, colX[c], bottom, widths[c], rowH);
    }
    const item = items[i];
    if (item) {
      const qty = Number(item.jumlah ?? 1) || 0;
      const harga = Number(item.harga) || 0;
      const lineTotal = qty * harga;
      sumJumlahHarga += lineTotal;
      const textY = cellTextY(bottom, rowH, cellSize);

      drawText(
        page,
        truncate(font, item.keterangan || "", cellSize, widths[0] - PAD * 2),
        colX[0] + PAD,
        textY,
        font,
        cellSize,
      );
      drawText(
        page,
        truncate(font, item.ukuran || "", cellSize, widths[1] - PAD * 2),
        colX[1] + PAD,
        textY,
        font,
        cellSize,
      );
      if (qty) {
        drawRight(
          page,
          formatNumberId(qty),
          colX[2] + widths[2] - PAD,
          textY,
          font,
          cellSize,
        );
      }
      if (harga) {
        drawRight(
          page,
          formatNumberId(harga),
          colX[3] + widths[3] - PAD,
          textY,
          font,
          cellSize,
        );
      }
      if (lineTotal) {
        drawRight(
          page,
          formatNumberId(lineTotal),
          colX[4] + widths[4] - PAD,
          textY,
          font,
          cellSize,
        );
      }
    }
    y = bottom;
  }

  // —— Ringkasan (kanan, di bawah tabel, spasi longgar) ——
  const total = Number(input.nilai) || sumJumlahHarga;
  const dp = Number(input.downpayment) || 0;
  const sisa = Math.max(0, total - dp);

  y -= 20;
  const summaryLabelX = colX[3];
  const summaryRight = colX[4] + widths[4];
  const summaryLines: [string, string][] = [
    ["Jumlah", formatCurrency(total)],
    ["Downpayment", formatCurrency(dp)],
    ["Sisa Tagihan", formatCurrency(sisa)],
  ];
  const summaryGap = 16;
  for (let i = 0; i < summaryLines.length; i++) {
    const [label, value] = summaryLines[i];
    const isLast = i === summaryLines.length - 1;
    drawText(page, label, summaryLabelX, y, isLast ? fontBold : font, 10);
    drawRight(
      page,
      value,
      summaryRight,
      y,
      isLast ? fontBold : font,
      10,
    );
    if (isLast) {
      // garis tipis di bawah sisa tagihan
      page.drawLine({
        start: { x: summaryLabelX, y: y - 4 },
        end: { x: summaryRight, y: y - 4 },
        thickness: 0.8,
        color: GRID,
      });
      page.drawLine({
        start: { x: summaryLabelX, y: y - 6.5 },
        end: { x: summaryRight, y: y - 6.5 },
        thickness: 0.8,
        color: GRID,
      });
    }
    y -= summaryGap;
  }

  // —— Footer dua kolom (kiri keterangan/bank, kanan tanda tangan) ——
  y -= 28;
  const footerTop = Math.max(y, MARGIN_BOTTOM + 100);
  y = footerTop;

  const leftColW = width * 0.58 - MARGIN_X;
  const rightEdge = width - MARGIN_X;

  drawText(page, "Keterangan :", MARGIN_X, y, fontBold, 10);
  let leftY = y - 14;
  if (input.keterangan?.trim()) {
    const ketLines = wrapLines(font, input.keterangan.trim(), 9, leftColW, 3);
    for (const line of ketLines) {
      drawText(page, line, MARGIN_X, leftY, font, 9);
      leftY -= 12;
    }
    leftY -= 4;
  }
  for (const line of bankLines) {
    drawText(
      page,
      truncate(font, line, 9, leftColW),
      MARGIN_X,
      leftY,
      font,
      9,
      MUTED,
    );
    leftY -= 12;
  }

  // Tanda tangan di bawah blok Keterangan + rekening (kiri)
  const signY = Math.max(leftY - 8, MARGIN_BOTTOM + 60);
  drawRight(page, "Hormat Kami,", rightEdge, signY, font, 10);
  drawRight(page, penandatangan, rightEdge, Math.max(signY - 52, MARGIN_BOTTOM + 8), font, 10);

  return out.save();
}

export function pdfBytesToBlobUrl(bytes: Uint8Array): string {
  const copy = Uint8Array.from(bytes);
  const blob = new Blob([copy], { type: "application/pdf" });
  return URL.createObjectURL(blob);
}
