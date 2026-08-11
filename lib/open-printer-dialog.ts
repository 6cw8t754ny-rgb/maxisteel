/**
 * Cetak PDF di tab baru — tidak menimpa tab MaxiSteel.
 * (iframe print / document.write di parent sering membuat Chrome "keluar" dari app)
 *
 * @param options.paper — "ncr95x11" → helper cetak dengan @page 9.5in × 11in
 *   agar dialog Print menampilkan / memilih ukuran kertas NCR itu.
 */
export async function openPrinterDialog(
  pdfUrl: string,
  options?: { paper?: "ncr95x11" },
): Promise<void> {
  if (options?.paper === "ncr95x11") {
    await openNcrPaperPrinterDialog(pdfUrl);
    return;
  }

  const popup = window.open(pdfUrl, "_blank");
  if (!popup || popup === window) {
    throw new Error(
      "Popup diblokir. Izinkan popup untuk domain ini, lalu coba Print lagi.",
    );
  }

  await waitPopupReady(popup);

  try {
    popup.focus();
    popup.print();
  } catch {
    /* user bisa Ctrl+P di tab PDF */
  }
}

function waitPopupReady(popup: Window): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    popup.addEventListener("load", () => finish());
    setTimeout(finish, 1500);
  });
}

/**
 * Cetak Surat Jalan / PO ke LX310.
 * CSS @page size 9.5in × 11in membantu Chrome menampilkan ukuran itu di Paper size.
 * (Daftar lengkap tetap dari driver printer — tambah form custom di Windows bila perlu.)
 */
async function openNcrPaperPrinterDialog(pdfUrl: string): Promise<void> {
  const popup = window.open("", "_blank");
  if (!popup || popup === window) {
    throw new Error(
      "Popup diblokir. Izinkan popup untuk domain ini, lalu coba Print lagi.",
    );
  }

  const safeUrl = pdfUrl.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  popup.document.open();
  popup.document.write(`<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Cetak NCR 9.5 × 11</title>
  <style>
    /* NCR continuous 9.5" × 11" — muncul di opsi Paper size bila didukung browser/driver */
    @page {
      size: 9.5in 11in;
      margin: 0;
    }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #525659;
    }
    .sheet {
      width: 9.5in;
      height: 11in;
      margin: 0 auto;
      background: #fff;
    }
    embed, iframe {
      display: block;
      width: 9.5in;
      height: 11in;
      border: 0;
    }
    @media print {
      html, body { background: #fff; }
      .sheet { margin: 0; box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <embed src="${safeUrl}" type="application/pdf" width="684" height="792" />
  </div>
  <script>
    (function () {
      function go() {
        try { window.focus(); window.print(); } catch (e) {}
      }
      setTimeout(go, 700);
    })();
  </script>
</body>
</html>`);
  popup.document.close();
}

/** Unduh file PDF (file.PDF) tanpa ganti tab MaxiSteel. */
export async function downloadPdfForPrint(
  bytes: Uint8Array,
  filename: string,
): Promise<void> {
  const copy = Uint8Array.from(bytes);
  const blob = new Blob([copy], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  a.target = "_blank";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
