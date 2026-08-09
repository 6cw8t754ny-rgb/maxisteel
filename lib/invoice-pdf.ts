import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

import { formatCurrency, formatNumberId } from "@/lib/format";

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
  nilai: number;
  downpayment: number;
  keterangan: string;
  items: InvoicePdfItem[];
  /** Offset konten dari atas halaman (pt). Default ~28mm (sejajar logo Excel). */
  contentTopPt?: number;
  kota?: string;
  bankLines?: string[];
  penandatangan?: string;
};

const A4_W = 595.28;
const A4_H = 841.89;
const MARGIN_X = 40;
const BLACK = rgb(0.05, 0.05, 0.05);
const GRID = rgb(0.15, 0.15, 0.15);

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

function tanggalBandung(tanggalISO: string, kota: string) {
  const m = /^(\d{4})-(\d{2})/.exec(tanggalISO.trim());
  if (!m) return `${kota}, —`;
  const year = m[1];
  const month = BULAN_ID[Number(m[2]) - 1] ?? m[2];
  return `${kota}, ${month} ${year}`;
}

/** Helvetica (WinAnsi) — ganti karakter di luar Latin dasar. */
function toWinAnsi(text: string) {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, "?");
}

function drawText(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  font: PDFFont,
  size: number,
) {
  page.drawText(toWinAnsi(text), {
    x,
    y,
    size,
    font,
    color: BLACK,
  });
}

function drawRight(
  page: PDFPage,
  text: string,
  right: number,
  y: number,
  font: PDFFont,
  size: number,
) {
  const t = toWinAnsi(text);
  const w = font.widthOfTextAtSize(t, size);
  page.drawText(t, { x: right - w, y, size, font, color: BLACK });
}

function truncate(font: PDFFont, text: string, size: number, maxWidth: number) {
  const raw = toWinAnsi(text);
  if (font.widthOfTextAtSize(raw, size) <= maxWidth) return raw;
  let t = raw;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}...`, size) > maxWidth) {
    t = t.slice(0, -1);
  }
  return `${t}...`;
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
    borderWidth: 0.8,
  });
}

/**
 * Layout mengikuti Invoice.xlsx MaxiSteel:
 * Bandung + Hal/Nomor/Proyek | logo/kop kanan
 * Kepada Yth
 * Tabel Keterangan | Ukuran | Jumlah | Harga | Jumlah Harga
 * Jumlah / Downpayment / Sisa Tagihan
 * Keterangan + rekening BCA | Hormat Kami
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
  const font = await out.embedFont(StandardFonts.Helvetica);
  const fontBold = await out.embedFont(StandardFonts.HelveticaBold);

  const kota = input.kota ?? "Bandung";
  const penandatangan = input.penandatangan ?? "Edward Ivan Salim";
  const bankLines = input.bankLines ?? [
    "* Pembayaran dapat ditransfer melalui rek BCA a/n Edward Ivan Salim",
    "No. AC 8100 74 9999",
  ];

  const contentTop = input.contentTopPt ?? Math.round((28 / 25.4) * 72);
  let y = height - contentTop;

  // Logo teks kanan atas hanya jika tidak ada kop PDF
  if (!hasKop) {
    drawRight(page, "MAXISTEEL", width - MARGIN_X, y + 6, fontBold, 16);
  }

  const metaSize = 11;
  drawText(page, tanggalBandung(input.tanggal, kota), MARGIN_X, y, font, metaSize);
  y -= 16;
  drawText(page, "Hal : Invoice", MARGIN_X, y, font, metaSize);
  y -= 14;
  drawText(
    page,
    `Nomor : ${input.nomor || ""}`,
    MARGIN_X,
    y,
    font,
    metaSize,
  );
  y -= 14;
  drawText(
    page,
    truncate(font, `Proyek : ${input.proyek || ""}`, metaSize, width - MARGIN_X * 2 - 160),
    MARGIN_X,
    y,
    font,
    metaSize,
  );
  y -= 28;

  drawText(page, "Kepada Yth :", MARGIN_X, y, font, metaSize);
  y -= 14;
  drawText(
    page,
    truncate(font, input.kontraktorNama || "Bapak / Ibu", metaSize, width / 2),
    MARGIN_X,
    y,
    font,
    metaSize,
  );
  y -= 14;
  drawText(page, "di tempat", MARGIN_X, y, font, metaSize);
  y -= 22;

  // Kolom tabel (lebar relatif seperti Excel)
  const tableW = width - MARGIN_X * 2;
  const col = {
    ket: { x: MARGIN_X, w: tableW * 0.38 },
    ukuran: { x: 0, w: tableW * 0.14 },
    jumlah: { x: 0, w: tableW * 0.12 },
    harga: { x: 0, w: tableW * 0.16 },
    jumlahHarga: { x: 0, w: tableW * 0.2 },
  };
  col.ukuran.x = col.ket.x + col.ket.w;
  col.jumlah.x = col.ukuran.x + col.ukuran.w;
  col.harga.x = col.jumlah.x + col.jumlah.w;
  col.jumlahHarga.x = col.harga.x + col.harga.w;

  const rowH = 18;
  const headerH = 20;
  const cellSize = 9;
  const headerSize = 9;

  // Header row
  const headerBottom = y - headerH + 4;
  for (const c of Object.values(col)) {
    drawCellBorder(page, c.x, headerBottom, c.w, headerH);
  }
  const headerY = headerBottom + 6;
  drawText(page, "Keterangan", col.ket.x + 4, headerY, fontBold, headerSize);
  drawText(page, "Ukuran", col.ukuran.x + 4, headerY, fontBold, headerSize);
  drawText(page, "Jumlah", col.jumlah.x + 4, headerY, fontBold, headerSize);
  drawText(page, "Harga", col.harga.x + 4, headerY, fontBold, headerSize);
  drawText(page, "Jumlah Harga", col.jumlahHarga.x + 4, headerY, fontBold, headerSize);
  y = headerBottom;

  const items = input.items.length
    ? input.items
    : [{ keterangan: "", ukuran: "", jumlah: 0, harga: 0 }];

  // Minimal baris kosong seperti Excel
  const minRows = Math.max(items.length, 8);
  let sumJumlahHarga = 0;

  for (let i = 0; i < minRows; i++) {
    if (y < 200) break;
    const item = items[i];
    const bottom = y - rowH;
    for (const c of Object.values(col)) {
      drawCellBorder(page, c.x, bottom, c.w, rowH);
    }
    if (item) {
      const qty = Number(item.jumlah ?? 1) || 0;
      const harga = Number(item.harga) || 0;
      const lineTotal = qty * harga;
      sumJumlahHarga += lineTotal;
      const textY = bottom + 5;
      drawText(
        page,
        truncate(font, item.keterangan || "", cellSize, col.ket.w - 8),
        col.ket.x + 4,
        textY,
        font,
        cellSize,
      );
      drawText(
        page,
        truncate(font, item.ukuran || "", cellSize, col.ukuran.w - 8),
        col.ukuran.x + 4,
        textY,
        font,
        cellSize,
      );
      if (qty) {
        drawRight(
          page,
          formatNumberId(qty),
          col.jumlah.x + col.jumlah.w - 4,
          textY,
          font,
          cellSize,
        );
      }
      if (harga) {
        drawRight(
          page,
          formatNumberId(harga),
          col.harga.x + col.harga.w - 4,
          textY,
          font,
          cellSize,
        );
      }
      if (lineTotal) {
        drawRight(
          page,
          formatNumberId(lineTotal),
          col.jumlahHarga.x + col.jumlahHarga.w - 4,
          textY,
          font,
          cellSize,
        );
      }
    }
    y = bottom;
  }

  const total = Number(input.nilai) || sumJumlahHarga;
  const dp = Number(input.downpayment) || 0;
  const sisa = Math.max(0, total - dp);

  // Ringkasan kanan bawah tabel
  y -= 6;
  const summaryX = col.harga.x;
  const summaryRight = col.jumlahHarga.x + col.jumlahHarga.w;
  const summaryLabelX = summaryX;
  const lines: [string, string][] = [
    ["Jumlah", formatCurrency(total)],
    ["Downpayment", formatCurrency(dp)],
    ["Sisa Tagihan", formatCurrency(sisa)],
  ];
  for (const [label, value] of lines) {
    y -= 14;
    drawText(page, label, summaryLabelX, y, font, 10);
    drawRight(page, value, summaryRight, y, font, 10);
  }

  // Footer
  y -= 36;
  drawText(page, "Keterangan :", MARGIN_X, y, font, 10);
  y -= 14;
  if (input.keterangan?.trim()) {
    drawText(
      page,
      truncate(font, input.keterangan.trim(), 9, width * 0.55),
      MARGIN_X,
      y,
      font,
      9,
    );
    y -= 12;
  }
  for (const line of bankLines) {
    drawText(page, line, MARGIN_X, y, font, 9);
    y -= 12;
  }

  // Tanda tangan kanan
  let sigY = y + 12 + bankLines.length * 12 + (input.keterangan?.trim() ? 12 : 0);
  sigY = Math.max(sigY, 110);
  drawRight(page, "Hormat Kami,", width - MARGIN_X, sigY, font, 10);
  drawRight(page, penandatangan, width - MARGIN_X, sigY - 56, font, 10);

  return out.save();
}

export function pdfBytesToBlobUrl(bytes: Uint8Array): string {
  const copy = Uint8Array.from(bytes);
  const blob = new Blob([copy], { type: "application/pdf" });
  return URL.createObjectURL(blob);
}
