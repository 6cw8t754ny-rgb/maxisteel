"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import { MoneyInput } from "@/components/ui/money-input";
import type { PoBahan, PoBahanItem } from "@/lib/database.types";
import { nextPoBahanNomor } from "@/lib/dokumen-nomor";
import { formatCurrency, formatDate, parseNumberId, todayLocalISO } from "@/lib/format";
import { downloadPdfForPrint, openPrinterDialog } from "@/lib/open-printer-dialog";
import { labelStatusPoBahan } from "@/lib/penawaran";
import {
  buildPoBahanPdf,
  pdfBytesToBlobUrl,
  poBahanPdfFilename,
} from "@/lib/po-bahan-pdf";
import { syncPoStokMasuk } from "@/lib/stok-sync";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = {
  initialList?: PoBahanWithItems[];
};

type PoBahanWithItems = PoBahan & { items: PoBahanItem[] };

type GeneratedPdf = {
  url: string;
  bytes: Uint8Array;
};

function downloadPdfBytes(bytes: Uint8Array, filename: string) {
  void downloadPdfForPrint(bytes, filename);
}

export function PoBahanPanel({ initialList = [] }: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const { runProtected, user } = useEditAuth();
  const [list, setList] = useState<PoBahanWithItems[]>(initialList);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    nomor: "",
    tanggal: todayLocalISO(),
    supplier: "",
    keterangan: "",
  });
  const [itemForms, setItemForms] = useState<
    Record<string, { item: string; ukuran: string; qty: string; harga: string }>
  >({});
  const [pdfById, setPdfById] = useState<Record<string, GeneratedPdf | null>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: err } = await supabase
      .from("po_bahan")
      .select("*")
      .order("tanggal", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(80);

    if (err) {
      setError(err.message);
      return;
    }

    const rows = data ?? [];
    const withItems = await Promise.all(
      rows.map(async (po) => {
        const { data: items } = await supabase
          .from("po_bahan_item")
          .select("*")
          .eq("po_bahan_id", po.id)
          .order("created_at", { ascending: true });
        return { ...po, items: items ?? [] };
      }),
    );

    setList(withItems);
    setError(null);
  }, [supabase]);

  const refreshNomor = useCallback(async () => {
    const tanggal = todayLocalISO();
    try {
      const nomor = await nextPoBahanNomor(supabase, tanggal);
      setForm((f) => ({ ...f, tanggal, nomor }));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuat nomor PO");
      setForm((f) => ({ ...f, tanggal }));
    }
  }, [supabase]);

  useEffect(() => {
    void load();
    void refreshNomor();
    const ch = supabase
      .channel("po-bahan-stok")
      .on("postgres_changes", { event: "*", schema: "public", table: "po_bahan" }, () =>
        void load(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "po_bahan_item" },
        () => void load(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [supabase, load, refreshNomor]);

  useEffect(() => {
    return () => {
      for (const pdf of Object.values(pdfById)) {
        if (pdf?.url) URL.revokeObjectURL(pdf.url);
      }
    };
  }, [pdfById]);

  async function addPoBahan(e: React.FormEvent) {
    e.preventDefault();
    const tanggal = todayLocalISO();
    let nomor: string;
    try {
      nomor = await nextPoBahanNomor(supabase, tanggal);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuat nomor PO");
      return;
    }
    const { error: err } = await supabase.from("po_bahan").insert({
      nomor,
      tanggal,
      supplier: form.supplier.trim(),
      keterangan: form.keterangan.trim(),
      status: "draft",
      ...(user?.id
        ? { created_by: user.id, updated_by: user.id }
        : {}),
    });
    if (err) {
      setError(err.message);
      return;
    }
    setForm({
      nomor: "",
      tanggal: todayLocalISO(),
      supplier: "",
      keterangan: "",
    });
    await refreshNomor();
    await load();
  }

  async function updateStatus(id: string, status: PoBahan["status"]) {
    const { error: err } = await supabase.from("po_bahan").update({ status }).eq("id", id);
    if (err) {
      setError(err.message);
      return;
    }
    try {
      const result = await syncPoStokMasuk(supabase, id, {
        createdBy: user?.id ?? null,
      });
      if (status === "diterima" && result.unmatched.length > 0) {
        const list = result.unmatched
          .slice(0, 5)
          .map((u) => `• ${u.uraian}${u.ukuran ? ` · ${u.ukuran}` : ""}`)
          .join("\n");
        setError(
          `PO diterima. ${result.matched} item masuk stok. ${result.unmatched.length} belum cocok katalog:\n${list}`,
        );
      } else {
        setError(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal sinkron stok dari PO");
    }
    await load();
  }

  async function addItem(poBahanId: string) {
    const formState = itemForms[poBahanId] ?? {
      item: "",
      ukuran: "",
      qty: "1",
      harga: "",
    };
    const item = formState.item.trim();
    if (!item) {
      setError("Isi nama item dulu.");
      return;
    }
    const harga = parseNumberId(formState.harga);
    if (harga <= 0) {
      setError("Isi harga satuan (wajib) supaya nilai stok akurat.");
      return;
    }

    const { error: err } = await supabase.from("po_bahan_item").insert({
      po_bahan_id: poBahanId,
      uraian: item,
      ukuran: formState.ukuran.trim(),
      qty: Number(formState.qty || 1),
      harga_satuan: harga,
    });
    if (err) {
      setError(err.message);
      return;
    }
    setItemForms((prev) => ({
      ...prev,
      [poBahanId]: { item: "", ukuran: "", qty: "1", harga: "" },
    }));
    const po = list.find((p) => p.id === poBahanId);
    if (po?.status === "diterima") {
      try {
        const result = await syncPoStokMasuk(supabase, poBahanId, {
          createdBy: user?.id ?? null,
        });
        if (result.unmatched.length > 0) {
          setError(
            `Item ditambah. ${result.unmatched.length} item PO belum cocok katalog stok.`,
          );
        } else {
          setError(null);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal sinkron stok");
      }
    } else {
      setError(null);
    }
    await load();
  }

  async function removeItem(id: string) {
    const parent = list.find((p) => p.items.some((it) => it.id === id));
    const { error: err } = await supabase.from("po_bahan_item").delete().eq("id", id);
    if (err) {
      setError(err.message);
      return;
    }
    if (parent?.status === "diterima") {
      try {
        await syncPoStokMasuk(supabase, parent.id, {
          createdBy: user?.id ?? null,
        });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal sinkron stok");
      }
    }
    await load();
  }

  async function generatePdf(po: PoBahanWithItems): Promise<GeneratedPdf | null> {
    setBusyId(po.id);
    setError(null);
    try {
      const bytes = await buildPoBahanPdf({
        nomor: po.nomor,
        tanggal: po.tanggal,
        penerima: po.supplier || "Bapak / Ibu",
        items: po.items.map((it) => ({
          namaBarang: it.uraian || "Item",
          ukuran: it.ukuran || "",
          jumlah: Number(it.qty) || 1,
        })),
        penerimaNama: "",
        hormatKamiNama: "",
      });
      const url = pdfBytesToBlobUrl(bytes);
      const next = { url, bytes };
      setPdfById((prev) => {
        if (prev[po.id]?.url) URL.revokeObjectURL(prev[po.id]!.url);
        return { ...prev, [po.id]: next };
      });
      return next;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal membuat PDF PO Bahan");
      return null;
    } finally {
      setBusyId(null);
    }
  }

  async function handleBuatPdf(po: PoBahanWithItems) {
    if (po.pdf_dibuat_at) return;
    const ok = window.confirm(
      `Buat file PDF sekali dengan nama ${poBahanPdfFilename(po.nomor)}?\n\nSetelah ini tombol Buat PDF terkunci. Preview tetap bisa dibuka.`,
    );
    if (!ok) return;
    const doc = pdfById[po.id] ?? (await generatePdf(po));
    if (!doc) return;
    await downloadPdfForPrint(doc.bytes, poBahanPdfFilename(po.nomor));
    const { error: err } = await supabase
      .from("po_bahan")
      .update({ pdf_dibuat_at: new Date().toISOString() })
      .eq("id", po.id);
    if (err) setError(err.message);
    else await load();
  }

  async function handleCetak(po: PoBahanWithItems) {
    if (po.dicetak_at) return;
    const ok = window.confirm(
      "Cetak PO Bahan sekali ke Epson LX310?\n\nPDF dibuka di tab baru — pilih Epson LX310, Paper size 9.5\"×11\" (NCR), Portrait, skala 100% (jangan Fit to page).\nJangan tutup tab MaxiSteel.\nSetelah ini tombol Print terkunci.",
    );
    if (!ok) return;
    const doc = pdfById[po.id] ?? (await generatePdf(po));
    if (!doc) return;
    try {
      await openPrinterDialog(doc.url, { paper: "ncr95x11" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal membuka dialog print");
      return;
    }
    const { error: err } = await supabase
      .from("po_bahan")
      .update({
        dicetak_at: new Date().toISOString(),
        status: "dipesan",
      })
      .eq("id", po.id);
    if (err) setError(err.message);
    else await load();
  }

  async function unlockPdf(po: PoBahanWithItems) {
    const { error: err } = await supabase
      .from("po_bahan")
      .update({ pdf_dibuat_at: null })
      .eq("id", po.id);
    if (err) setError(err.message);
    else await load();
  }

  async function unlockPrint(po: PoBahanWithItems) {
    const { error: err } = await supabase
      .from("po_bahan")
      .update({ dicetak_at: null })
      .eq("id", po.id);
    if (err) setError(err.message);
    else await load();
  }

  return (
    <section className="rounded-2xl border bg-white p-6 shadow-sm">
      <h3 className="font-semibold text-black">PO Bahan</h3>
      <p className="mt-1 text-sm text-black">
        Pembelian masuk stock inventory (bukan per proyek). Status{" "}
        <span className="font-medium">diterima</span> → stok masuk FIFO. Cetak
        Epson LX310 · NCR 9.5″×11″.
      </p>

      {error ? (
        <p className="mt-3 whitespace-pre-line rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-black">
          {error}
        </p>
      ) : null}

      <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={addPoBahan}>
        <label className="block text-sm font-medium text-black">
          Nomor PO
          <input
            readOnly
            value={form.nomor || "—"}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-black"
          />
          <span className="mt-1 block text-xs text-slate-600">
            Otomatis: PO + tahun + bulan + urutan (contoh PO2608001)
          </span>
        </label>
        <label className="block text-sm font-medium text-black">
          Tanggal
          <input
            readOnly
            type="date"
            value={form.tanggal}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-black"
          />
          <span className="mt-1 block text-xs text-slate-600">
            Otomatis: tanggal hari PO dibuat
          </span>
        </label>
        <Field
          label="Penerima (Kepada Yth)"
          value={form.supplier}
          onChange={(v) => setForm({ ...form, supplier: v })}
          placeholder="Nama penerima"
        />
        <Field
          label="Keterangan"
          value={form.keterangan}
          onChange={(v) => setForm({ ...form, keterangan: v })}
        />
        <div className="sm:col-span-2">
          <button
            type="submit"
            className="rounded-xl border border-slate-900 bg-slate-200 px-4 py-2 text-sm text-black"
          >
            Tambah PO Bahan
          </button>
        </div>
      </form>

      <ul className="mt-6 space-y-4">
        {list.length === 0 ? (
          <li className="text-sm text-slate-600">Belum ada PO Bahan.</li>
        ) : null}
        {list.map((po) => {
          const itemForm = itemForms[po.id] ?? {
            item: "",
            ukuran: "",
            qty: "1",
            harga: "",
          };
          const pdfLocked = Boolean(po.pdf_dibuat_at);
          const printLocked = Boolean(po.dicetak_at);
          const busy = busyId === po.id;
          return (
            <li key={po.id} className="rounded-xl border px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-black">
                    {po.nomor} · {formatDate(po.tanggal)}
                  </p>
                  <p className="text-xs text-slate-600">
                    Penerima: {po.supplier || "—"}
                    {po.keterangan ? ` · ${po.keterangan}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(["draft", "dipesan", "diterima"] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => updateStatus(po.id, status)}
                      className={`rounded-lg border px-2 py-1 text-xs ${
                        po.status === status
                          ? "border-slate-900 bg-slate-200"
                          : "border-slate-200 bg-white"
                      }`}
                    >
                      {labelStatusPoBahan(status)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3 border-t border-slate-100 pt-3">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Item dipesan
                </p>
                <ul className="mt-2 space-y-1">
                  {po.items.length === 0 ? (
                    <li className="text-xs text-slate-500">Belum ada item.</li>
                  ) : null}
                  {po.items.map((item) => {
                    const qty = Number(item.qty) || 0;
                    const harga = Number(item.harga_satuan) || 0;
                    const subtotal = qty * harga;
                    return (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs"
                      >
                        <span className="text-black">
                          {item.uraian}
                          {item.ukuran ? ` · ${item.ukuran}` : ""}
                          {" · "}
                          {qty} × {formatCurrency(harga)}
                          {" = "}
                          <span className="font-medium tabular-nums">
                            {formatCurrency(subtotal)}
                          </span>
                        </span>
                        <button
                          type="button"
                          className="text-rose-700 hover:underline"
                          onClick={() => removeItem(item.id)}
                        >
                          Hapus
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {po.items.length > 0 ? (
                  <p className="mt-2 text-right text-sm font-semibold tabular-nums text-black">
                    Total PO{" "}
                    {formatCurrency(
                      po.items.reduce(
                        (acc, it) =>
                          acc +
                          (Number(it.qty) || 0) * (Number(it.harga_satuan) || 0),
                        0,
                      ),
                    )}
                  </p>
                ) : null}

                <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  <label className="block text-xs font-medium sm:col-span-2">
                    Item
                    <input
                      className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                      value={itemForm.item}
                      placeholder="Nama barang (manual)"
                      onChange={(e) =>
                        setItemForms((prev) => ({
                          ...prev,
                          [po.id]: { ...itemForm, item: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="block text-xs font-medium">
                    Ukuran
                    <input
                      className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                      value={itemForm.ukuran}
                      placeholder="Manual"
                      onChange={(e) =>
                        setItemForms((prev) => ({
                          ...prev,
                          [po.id]: { ...itemForm, ukuran: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="block text-xs font-medium">
                    Qty
                    <input
                      type="number"
                      className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                      value={itemForm.qty}
                      onChange={(e) =>
                        setItemForms((prev) => ({
                          ...prev,
                          [po.id]: { ...itemForm, qty: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <div className="text-xs [&_label]:text-xs [&_input]:rounded-lg [&_input]:px-2 [&_input]:py-1.5">
                    <MoneyInput
                      label="Harga satuan *"
                      value={itemForm.harga}
                      required
                      onChange={(v) =>
                        setItemForms((prev) => ({
                          ...prev,
                          [po.id]: { ...itemForm, harga: v },
                        }))
                      }
                    />
                    {Number(itemForm.qty || 0) > 0 &&
                    parseNumberId(itemForm.harga) > 0 ? (
                      <p className="mt-1 text-[11px] tabular-nums text-slate-600">
                        Total baris{" "}
                        {formatCurrency(
                          Number(itemForm.qty || 0) *
                            parseNumberId(itemForm.harga),
                        )}
                      </p>
                    ) : null}
                  </div>
                </div>
                <button
                  type="button"
                  className="mt-2 rounded-lg border border-slate-900 bg-slate-200 px-3 py-1.5 text-xs text-black"
                  onClick={() => addItem(po.id)}
                >
                  Tambah item ke PO
                </button>
              </div>

              <div className="mt-4 border-t border-slate-100 pt-3">
                <p className="text-xs font-medium text-black">
                  Preview · PDF · Cetak LX310 (NCR)
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Pilih Epson LX310 · Paper size 9.5″×11″ · Portrait · skala 100% /
                  Actual size. Print membuka tab baru.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy || po.items.length === 0}
                    onClick={() => void generatePdf(po)}
                    className="rounded-lg border border-slate-900 bg-slate-200 px-3 py-1.5 text-xs text-black disabled:opacity-60"
                  >
                    {busy ? "Menyiapkan…" : "Preview"}
                  </button>
                  {!pdfLocked ? (
                    <button
                      type="button"
                      disabled={busy || po.items.length === 0}
                      onClick={() => void handleBuatPdf(po)}
                      className="rounded-lg border border-slate-900 bg-white px-3 py-1.5 text-xs text-black disabled:opacity-60"
                    >
                      file.PDF
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => runProtected(() => void unlockPdf(po))}
                      className="rounded-lg border border-amber-700 bg-amber-100 px-3 py-1.5 text-xs text-black"
                    >
                      Buka kunci PDF
                    </button>
                  )}
                  {!printLocked ? (
                    <button
                      type="button"
                      disabled={busy || po.items.length === 0}
                      onClick={() => void handleCetak(po)}
                      className="rounded-lg border border-slate-900 bg-slate-900 px-3 py-1.5 text-xs text-white disabled:opacity-60"
                    >
                      Print
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => runProtected(() => void unlockPrint(po))}
                      className="rounded-lg border border-amber-700 bg-amber-100 px-3 py-1.5 text-xs text-black"
                    >
                      Buka kunci cetak
                    </button>
                  )}
                </div>
                {pdfById[po.id]?.url ? (
                  <iframe
                    title={`Preview PO Bahan ${po.nomor}`}
                    src={pdfById[po.id]!.url}
                    className="mt-3 h-[420px] w-full rounded-xl border border-slate-300 bg-white"
                  />
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
}) {
  return (
    <label className="block text-sm font-medium text-black">
      {label}
      <input
        type={type}
        className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
