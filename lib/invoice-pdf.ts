import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

import { formatCurrency, formatNumberId } from "@/lib/format";

/**
 * Helvetica standar PDF — selalu rapi di preview/cetak.
 * (DINPro OTF sebelumnya pecah saat di-embed lewat fontkit.)
 */
async function embedInvoiceFonts(doc: PDFDocument): Promise<{
  font: PDFFont;
  fontBold: PDFFont;
}> {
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

export type InvoicePdfRiwayat = {
  tanggal: string;
  jenis: "utama" | "cicilan" | "pelunasan";
  nilai: number;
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
  /** Total setelah diskon (= Jumlah di ringkasan). */
  nilai: number;
  /** Jumlah harga sebelum diskon (opsional). */
  jumlahHarga?: number;
  /** Diskon penawaran (opsional). */
  diskon?: number;
  /**
   * Riwayat tagihan sampai invoice ini (DP + cicilan + …), urut tanggal.
   * Format cetak: Downpayment / tanggal cicilan → nilai.
   */
  riwayatBayar?: InvoicePdfRiwayat[];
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
/** INV2608001 → "INV 2608 001" (hanya tampilan PDF). */
function formatNomorDisplay(nomor: string) {
  const raw = String(nomor || "").trim();
  const m = /^(INV|SJ|PO)(\d{2})(\d{2})(\d{3})$/i.exec(raw);
  if (m) return `${m[1].toUpperCase()} ${m[2]}${m[3]} ${m[4]}`;
  // Pola lain: huruf + angka → sisip spasi
  const m2 = /^([A-Za-z]+)[-_]?(\d+)$/.exec(raw);
  if (m2) return `${m2[1].toUpperCase()} ${m2[2]}`;
  return raw;
}

/** Contoh: Bandung, 10/08/2026 */
function tanggalBandung(tanggalISO: string, kota: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(tanggalISO.trim());
  if (!m) return `${kota}, -`;
  return `${kota}, ${m[3]}/${m[2]}/${m[1]}`;
}

/** Contoh: 10/08/2026 */
function formatTanggalPendek(tanggalISO: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(tanggalISO || "").trim());
  if (!m) return "";
  return `${m[3]}/${m[2]}/${m[1]}`;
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

/** Contoh: 20 April 2026 (format mockup invoice) */
function formatTanggalPanjang(tanggalISO: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(tanggalISO || "").trim());
  if (!m) return "";
  const bulan = BULAN_ID[Number(m[2]) - 1] || m[2];
  return `${Number(m[3])} ${bulan} ${m[1]}`;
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

function textWidth(font: PDFFont, text: string, size: number) {
  const t = toWinAnsi(text);
  if (!t) return 0;
  return font.widthOfTextAtSize(t, size);
}

function drawText(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  font: PDFFont,
  size: number,
  color = BLACK,
) {
  const t = toWinAnsi(text);
  if (!t) return;
  page.drawText(t, { x, y, size, font, color });
}

function drawRight(
  page: PDFPage,
  text: string,
  right: number,
  y: number,
  font: PDFFont,
  size: number,
  color = BLACK,
) {
  const t = toWinAnsi(text);
  if (!t) return;
  const w = textWidth(font, t, size);
  drawText(page, t, right - w, y, font, size, color);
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
  const bankLines = input.bankLines ?? ["BCA a/n Edward Ivan Salim"];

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
      drawText(page, display, MARGIN_X + labelW, y, font, metaSize, BLACK);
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

  // —— Tabel (rapatkan ke 1 lembar bila tanggung; multi-halaman hanya jika perlu) ——
  const tableW = width - MARGIN_X * 2;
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
  const ROW_H_IDEAL = 24;
  const ROW_H_MIN = 15;
  const HEADER_H = 26;
  const diskonAmt = Math.max(0, Number(input.diskon) || 0);
  const jumlahHargaAmt = Math.max(0, Number(input.jumlahHarga) || 0);
  const showDiskon = diskonAmt > 0;
  const riwayatBayar = input.riwayatBayar ?? [];
  // Ringkasan: Jumlah (+diskon) + riwayat + Sisa Tagihan
  const footerReserve =
    150 + (showDiskon ? 36 : 0) + Math.max(1, riwayatBayar.length) * 16 + 40;
  const contTop = Math.round((28 / 25.4) * 72);

  const items = input.items.length
    ? input.items
    : [{ keterangan: "", ukuran: "", jumlah: 0, harga: 0 }];

  /** Coba muatkan semua item di halaman ini dengan menyusutkan tinggi baris. */
  function fitRowHeight(tableTopY: number, count: number): number | null {
    if (count <= 0) return ROW_H_IDEAL;
    const avail = tableTopY - HEADER_H - (MARGIN_BOTTOM + footerReserve);
    if (avail < ROW_H_MIN) return null;
    if (count * ROW_H_IDEAL <= avail) return ROW_H_IDEAL;
    if (count * ROW_H_MIN > avail) return null;
    return Math.max(ROW_H_MIN, Math.floor(avail / count));
  }

  function drawTableHeader(p: PDFPage, topY: number, headerH: number, headerSize: number) {
    const headerBottom = topY - headerH;
    for (let i = 0; i < widths.length; i++) {
      drawCellBorder(p, colX[i], headerBottom, widths[i], headerH);
    }
    const headerTextY = cellTextY(headerBottom, headerH, headerSize);
    headers.forEach((h, i) => {
      if (i >= 2) {
        drawRight(
          p,
          h,
          colX[i] + widths[i] - PAD,
          headerTextY,
          fontBold,
          headerSize,
        );
      } else {
        drawText(p, h, colX[i] + PAD, headerTextY, fontBold, headerSize);
      }
    });
    return headerBottom;
  }

  function drawBodyRow(
    p: PDFPage,
    topY: number,
    rowH: number,
    cellSize: number,
    item: InvoicePdfItem | undefined,
  ) {
    const bottom = topY - rowH;
    for (let c = 0; c < widths.length; c++) {
      drawCellBorder(p, colX[c], bottom, widths[c], rowH);
    }
    let lineTotal = 0;
    if (item) {
      const qty = Number(item.jumlah ?? 1) || 0;
      const harga = Number(item.harga) || 0;
      lineTotal = qty * harga;
      const textY = cellTextY(bottom, rowH, cellSize);
      drawText(
        p,
        truncate(font, item.keterangan || "", cellSize, widths[0] - PAD * 2),
        colX[0] + PAD,
        textY,
        font,
        cellSize,
      );
      drawText(
        p,
        truncate(font, item.ukuran || "", cellSize, widths[1] - PAD * 2),
        colX[1] + PAD,
        textY,
        font,
        cellSize,
      );
      if (qty) {
        drawRight(
          p,
          formatNumberId(qty),
          colX[2] + widths[2] - PAD,
          textY,
          font,
          cellSize,
        );
      }
      if (harga) {
        drawRight(
          p,
          formatNumberId(harga),
          colX[3] + widths[3] - PAD,
          textY,
          font,
          cellSize,
        );
      }
      if (lineTotal) {
        drawRight(
          p,
          formatNumberId(lineTotal),
          colX[4] + widths[4] - PAD,
          textY,
          font,
          cellSize,
        );
      }
    }
    return { bottom, lineTotal };
  }

  let sumJumlahHarga = 0;
  let itemIdx = 0;
  let firstTablePage = true;

  // Halaman 1: kalau tanggung, rapatkan baris agar tetap 1 lembar.
  const squeezeRowH = fitRowHeight(y, items.length);
  const singlePage = squeezeRowH != null;

  while (itemIdx < items.length) {
    if (!firstTablePage) {
      page = out.addPage([width, height]);
      y = height - contTop;
      drawText(
        page,
        `Invoice ${formatNomorDisplay(input.nomor || "")} (lanjutan)`,
        MARGIN_X,
        y,
        font,
        9,
        MUTED,
      );
      y -= 18;
    }

    const rowH =
      firstTablePage && singlePage ? squeezeRowH! : ROW_H_IDEAL;
    const cellSize = rowH >= 20 ? 8.5 : rowH >= 17 ? 8 : 7.5;
    const headerSize = cellSize;
    const headerH = Math.max(20, Math.round(HEADER_H * (rowH / ROW_H_IDEAL)));

    y = drawTableHeader(page, y, headerH, headerSize);

    const remaining = items.length - itemIdx;
    const fitWithFooter = Math.max(
      0,
      Math.floor((y - (MARGIN_BOTTOM + footerReserve)) / rowH),
    );
    const fitTight = Math.max(
      0,
      Math.floor((y - (MARGIN_BOTTOM + 36)) / rowH),
    );

    let drawCount: number;
    if (singlePage && firstTablePage) {
      // Semua item; pad kosong min 6 hanya jika tinggi baris masih ideal (longgar).
      const padTarget =
        items.length < 6 && rowH === ROW_H_IDEAL
          ? Math.min(6, fitWithFooter)
          : remaining;
      drawCount = Math.max(remaining, padTarget);
    } else {
      const canFinish = remaining <= fitWithFooter && fitWithFooter > 0;
      const capacity = canFinish ? fitWithFooter : Math.max(fitTight, 1);
      drawCount = canFinish
        ? Math.min(
            Math.max(remaining, firstTablePage && remaining < 6 ? 6 : remaining),
            capacity,
          )
        : Math.min(remaining, capacity);
    }

    for (let i = 0; i < drawCount; i++) {
      const item = itemIdx < items.length ? items[itemIdx] : undefined;
      if (item) itemIdx += 1;
      const { bottom, lineTotal } = drawBodyRow(
        page,
        y,
        rowH,
        cellSize,
        item,
      );
      sumJumlahHarga += lineTotal;
      y = bottom;
    }

    firstTablePage = false;
    if (itemIdx >= items.length) break;
  }

  // Jika tabel mengisi sampai bawah, taruh ringkasan + footer di halaman baru.
  if (y < MARGIN_BOTTOM + footerReserve) {
    page = out.addPage([width, height]);
    y = height - contTop;
    drawText(
      page,
      `Invoice ${formatNomorDisplay(input.nomor || "")} (lanjutan)`,
      MARGIN_X,
      y,
      font,
      9,
      MUTED,
    );
    y -= 24;
  }

  // —— Ringkasan (format: Jumlah → Downpayment → tanggal cicilan → Sisa Tagihan)
  const totalSetelahDiskon = Number(input.nilai) || sumJumlahHarga;
  const jumlahSebelum =
    jumlahHargaAmt > 0
      ? jumlahHargaAmt
      : showDiskon
        ? totalSetelahDiskon + diskonAmt
        : totalSetelahDiskon;
  const totalRiwayat = riwayatBayar.reduce(
    (acc, r) => acc + (Number(r.nilai) || 0),
    0,
  );
  const sisaTagihan = Math.max(0, totalSetelahDiskon - totalRiwayat);

  y -= 22;
  const summaryLabelX = colX[3];
  const summaryRight = colX[4] + widths[4];
  const summaryGap = 15;

  type SummaryLine = {
    label: string;
    value: string;
    bold?: boolean;
    ruleBefore?: boolean;
    doubleUnderline?: boolean;
  };
  const summaryLines: SummaryLine[] = [];
  if (showDiskon) {
    summaryLines.push(
      { label: "Jumlah harga", value: formatCurrency(jumlahSebelum) },
      { label: "Diskon", value: formatCurrency(diskonAmt) },
    );
  }
  summaryLines.push({
    label: "Jumlah",
    value: formatCurrency(totalSetelahDiskon),
  });
  for (const r of riwayatBayar) {
    if (r.jenis === "utama") {
      summaryLines.push({
        label: "Downpayment",
        value: formatCurrency(r.nilai),
      });
    } else {
      // Cicilan / pelunasan: label = tanggal masuk saja
      summaryLines.push({
        label: formatTanggalPanjang(r.tanggal) || formatTanggalPendek(r.tanggal) || "—",
        value: formatCurrency(r.nilai),
      });
    }
  }
  summaryLines.push({
    label: "Sisa Tagihan",
    value: formatCurrency(sisaTagihan),
    ruleBefore: true,
    doubleUnderline: true,
  });

  for (const line of summaryLines) {
    if (line.ruleBefore) {
      y -= 4;
      page.drawLine({
        start: { x: summaryLabelX, y: y + 10 },
        end: { x: summaryRight, y: y + 10 },
        thickness: 0.7,
        color: GRID,
      });
      y -= 4;
    }
    const f = line.bold ? fontBold : font;
    drawText(page, line.label, summaryLabelX, y, f, 10);
    drawRight(page, line.value, summaryRight, y, f, 10);
    if (line.doubleUnderline) {
      // Double underline hanya di bawah nilai (bukan full baris)
      const valueW = textWidth(f, line.value, 10);
      const ux0 = summaryRight - valueW;
      page.drawLine({
        start: { x: ux0, y: y - 4 },
        end: { x: summaryRight, y: y - 4 },
        thickness: 0.8,
        color: GRID,
      });
      page.drawLine({
        start: { x: ux0, y: y - 6.5 },
        end: { x: summaryRight, y: y - 6.5 },
        thickness: 0.8,
        color: GRID,
      });
    }
    y -= summaryGap;
  }

  // —— Footer dua kolom (kiri bank, kanan tanda tangan) ——
  y -= 28;
  const footerTop = Math.max(y, MARGIN_BOTTOM + 100);
  y = footerTop;

  const leftColW = width * 0.58 - MARGIN_X;
  const rightEdge = width - MARGIN_X;

  let leftY = y;
  if (input.keterangan?.trim()) {
    drawText(page, "Keterangan :", MARGIN_X, leftY, fontBold, 10);
    leftY -= 14;
    const ketLines = wrapLines(font, input.keterangan.trim(), 9, leftColW, 3);
    for (const line of ketLines) {
      drawText(page, line, MARGIN_X, leftY, font, 9);
      leftY -= 12;
    }
    leftY -= 6;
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

  const signY = Math.max(leftY - 8, MARGIN_BOTTOM + 60);
  drawRight(page, "Hormat Kami,", rightEdge, signY, font, 10);
  drawRight(
    page,
    penandatangan,
    rightEdge,
    Math.max(signY - 52, MARGIN_BOTTOM + 8),
    font,
    10,
  );

  return out.save();
}

export function pdfBytesToBlobUrl(bytes: Uint8Array): string {
  const copy = Uint8Array.from(bytes);
  const blob = new Blob([copy], { type: "application/pdf" });
  return URL.createObjectURL(blob);
}
