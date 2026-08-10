/**
 * Simpan PDF tanpa pernah menavigasi tab MaxiSteel.
 *
 * Penyebab "keluar dari software" yang sering:
 * 1. iframe/embed PDF di halaman → tombol print di viewer Chrome mengganti tab
 * 2. <a download> yang gagal → browser membuka blob: di tab yang sama
 */

function triggerAnchorDownload(url: string, filename: string, targetBlank: boolean) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  if (targetBlank) a.target = "_blank";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function downloadPdfForPrint(
  bytes: Uint8Array,
  filename: string,
): Promise<void> {
  const copy = Uint8Array.from(bytes);
  const blob = new Blob([copy], { type: "application/pdf" });

  // Paling aman: dialog "Save As" native — tidak ganti tab
  const w = window as Window & {
    showSaveFilePicker?: (options: {
      suggestedName?: string;
      types?: { description: string; accept: Record<string, string[]> }[];
    }) => Promise<{
      createWritable: () => Promise<{
        write: (data: Blob | Uint8Array) => Promise<void>;
        close: () => Promise<void>;
      }>;
    }>;
  };

  if (typeof w.showSaveFilePicker === "function") {
    try {
      const handle = await w.showSaveFilePicker({
        suggestedName: filename,
        types: [
          {
            description: "PDF",
            accept: { "application/pdf": [".pdf"] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return;
    } catch (err) {
      // User cancel → jangan fallback navigasi
      if (err instanceof DOMException && err.name === "AbortError") return;
      // Lanjut ke fallback unduh
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    // target=_blank: kalau download diabaikan browser, PDF buka tab baru
    // (bukan menimpa MaxiSteel)
    triggerAnchorDownload(url, filename, true);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

/** @deprecated */
export async function openPrinterDialog(
  _pdfUrl: string,
  opts?: { bytes?: Uint8Array; filename?: string },
): Promise<void> {
  if (opts?.bytes && opts.filename) {
    await downloadPdfForPrint(opts.bytes, opts.filename);
  }
}
