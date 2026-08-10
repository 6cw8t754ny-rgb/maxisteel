"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import type { Pekerjaan, SuratJalan, SuratJalanItem } from "@/lib/database.types";
import { nextSuratJalanNomor } from "@/lib/dokumen-nomor";
import { formatDate, todayLocalISO } from "@/lib/format";
import { labelStatusSuratJalan } from "@/lib/penawaran";
import {
  buildSuratJalanPdf,
  pdfBytesToBlobUrl,
  suratJalanPdfFilename,
} from "@/lib/surat-jalan-pdf";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = {
  penawaranId: string;
  kontraktorNama?: string;
  initialList?: SuratJalanWithItems[];
  initialPekerjaan?: Pekerjaan[];
};

type SuratJalanWithItems = SuratJalan & { items: SuratJalanItem[] };

type GeneratedPdf = {
  url: string;
  bytes: Uint8Array;
};

async function openPrinterDialog(pdfUrl: string): Promise<void> {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("title", "Cetak surat jalan NCR");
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

export function SuratJalanPanel({
  penawaranId,
  kontraktorNama = "",
  initialList = [],
  initialPekerjaan = [],
}: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const { runProtected } = useEditAuth();
  const [list, setList] = useState<SuratJalanWithItems[]>(initialList);
  const [pekerjaan, setPekerjaan] = useState<Pekerjaan[]>(initialPekerjaan);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    nomor: "",
    tanggal: todayLocalISO(),
    pengirim: "",
    penerima: "",
    kendaraan: "",
    keterangan: "",
  });
  const [itemForms, setItemForms] = useState<
    Record<string, { item: string; ukuran: string; qty: string }>
  >({});
  const [pdfById, setPdfById] = useState<Record<string, GeneratedPdf | null>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [sjRes, pkRes] = await Promise.all([
      supabase
        .from("surat_jalan")
        .select("*")
        .eq("penawaran_id", penawaranId)
        .order("tanggal", { ascending: false }),
      supabase
        .from("pekerjaan")
        .select("*")
        .eq("penawaran_id", penawaranId)
        .order("created_at", { ascending: true }),
    ]);

    if (sjRes.error) {
      setError(sjRes.error.message);
      return;
    }

    const rows = sjRes.data ?? [];
    const withItems = await Promise.all(
      rows.map(async (sj) => {
        const { data: items } = await supabase
          .from("surat_jalan_item")
          .select("*")
          .eq("surat_jalan_id", sj.id)
          .order("created_at", { ascending: true });
        return { ...sj, items: items ?? [] };
      }),
    );

    setList(withItems);
    setPekerjaan(pkRes.data ?? []);
    setError(null);
  }, [supabase, penawaranId]);

  const refreshNomor = useCallback(async () => {
    const tanggal = todayLocalISO();
    try {
      const nomor = await nextSuratJalanNomor(supabase, tanggal);
      setForm((f) => ({ ...f, tanggal, nomor }));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuat nomor SJ");
      setForm((f) => ({ ...f, tanggal }));
    }
  }, [supabase]);

  useEffect(() => {
    load();
    void refreshNomor();
    const ch = supabase
      .channel(`surat-jalan-${penawaranId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "surat_jalan" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "surat_jalan_item" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "pekerjaan" }, load)
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [supabase, penawaranId, load, refreshNomor]);

  useEffect(() => {
    return () => {
      for (const pdf of Object.values(pdfById)) {
        if (pdf?.url) URL.revokeObjectURL(pdf.url);
      }
    };
  }, [pdfById]);

  async function addSuratJalan(e: React.FormEvent) {
    e.preventDefault();
    const tanggal = todayLocalISO();
    let nomor: string;
    try {
      nomor = await nextSuratJalanNomor(supabase, tanggal);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuat nomor SJ");
      return;
    }
    const { error: err } = await supabase.from("surat_jalan").insert({
      penawaran_id: penawaranId,
      nomor,
      tanggal,
      pengirim: form.pengirim.trim(),
      penerima: form.penerima.trim() || kontraktorNama.trim(),
      kendaraan: form.kendaraan.trim(),
      keterangan: form.keterangan.trim(),
      status: "draft",
    });
    if (err) {
      setError(err.message);
      return;
    }
    setForm({
      nomor: "",
      tanggal: todayLocalISO(),
      pengirim: "",
      penerima: "",
      kendaraan: "",
      keterangan: "",
    });
    await refreshNomor();
    await load();
  }

  async function updateStatus(id: string, status: SuratJalan["status"]) {
    const { error: err } = await supabase.from("surat_jalan").update({ status }).eq("id", id);
    if (err) setError(err.message);
    else await load();
  }

  async function addItem(suratJalanId: string) {
    const formState = itemForms[suratJalanId] ?? {
      item: "",
      ukuran: "",
      qty: "1",
    };
    const item = formState.item.trim();
    if (!item) {
      setError("Isi nama item dulu.");
      return;
    }

    const { error: err } = await supabase.from("surat_jalan_item").insert({
      surat_jalan_id: suratJalanId,
      pekerjaan_id: null,
      uraian: item,
      ukuran: formState.ukuran.trim(),
      qty: Number(formState.qty || 1),
    });
    if (err) {
      setError(err.message);
      return;
    }
    setItemForms((prev) => ({
      ...prev,
      [suratJalanId]: { item: "", ukuran: "", qty: "1" },
    }));
    await load();
  }

  async function removeItem(id: string) {
    const { error: err } = await supabase.from("surat_jalan_item").delete().eq("id", id);
    if (err) setError(err.message);
    else await load();
  }

  async function generatePdf(sj: SuratJalanWithItems): Promise<GeneratedPdf | null> {
    setBusyId(sj.id);
    setError(null);
    try {
      const bytes = await buildSuratJalanPdf({
        nomor: sj.nomor,
        tanggal: sj.tanggal,
        kepadaYth: sj.penerima || kontraktorNama || "Bapak / Ibu",
        items: sj.items.map((it) => ({
          namaBarang: it.uraian || "Item",
          ukuran: it.ukuran || "",
          jumlah: Number(it.qty) || 1,
        })),
        // Nama di dalam ( ) dikosongkan seperti Excel — diisi tangan di NCR
        tandaTerimaNama: "",
        pengirimNama: "",
        pemeriksaNama: "",
        hormatKamiNama: "",
      });
      const url = pdfBytesToBlobUrl(bytes);
      const next = { url, bytes };
      setPdfById((prev) => {
        if (prev[sj.id]?.url) URL.revokeObjectURL(prev[sj.id]!.url);
        return { ...prev, [sj.id]: next };
      });
      return next;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal membuat PDF surat jalan");
      return null;
    } finally {
      setBusyId(null);
    }
  }

  async function handleBuatPdf(sj: SuratJalanWithItems) {
    if (sj.pdf_dibuat_at) return;
    const ok = window.confirm(
      `Buat file PDF sekali dengan nama ${suratJalanPdfFilename(sj.nomor)}?\n\nSetelah ini tombol Buat PDF terkunci. Preview tetap bisa dibuka.`,
    );
    if (!ok) return;
    const doc = pdfById[sj.id] ?? (await generatePdf(sj));
    if (!doc) return;
    downloadPdfBytes(doc.bytes, suratJalanPdfFilename(sj.nomor));
    const { error: err } = await supabase
      .from("surat_jalan")
      .update({ pdf_dibuat_at: new Date().toISOString() })
      .eq("id", sj.id);
    if (err) setError(err.message);
    else await load();
  }

  async function handleCetak(sj: SuratJalanWithItems) {
    if (sj.dicetak_at) return;
    const ok = window.confirm(
      "Cetak surat jalan sekali ke Epson LX310?\n\nDi dialog print pilih Epson LX310, kertas NCR / continuous, skala 100% / Actual size.\nSetelah ini cetak terkunci; ulang butuh sandi pemilik.",
    );
    if (!ok) return;
    const doc = pdfById[sj.id] ?? (await generatePdf(sj));
    if (!doc) return;
    try {
      await openPrinterDialog(doc.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal membuka dialog print");
      return;
    }
    const { error: err } = await supabase
      .from("surat_jalan")
      .update({
        dicetak_at: new Date().toISOString(),
        status: "dikirim",
      })
      .eq("id", sj.id);
    if (err) setError(err.message);
    else await load();
  }

  async function unlockPdf(sj: SuratJalanWithItems) {
    const { error: err } = await supabase
      .from("surat_jalan")
      .update({ pdf_dibuat_at: null })
      .eq("id", sj.id);
    if (err) setError(err.message);
    else await load();
  }

  async function unlockPrint(sj: SuratJalanWithItems) {
    const { error: err } = await supabase
      .from("surat_jalan")
      .update({ dicetak_at: null })
      .eq("id", sj.id);
    if (err) setError(err.message);
    else await load();
  }

  return (
    <section className="rounded-2xl border bg-white p-6 shadow-sm">
      <h3 className="font-semibold text-black">Surat jalan</h3>
      <p className="mt-1 text-sm text-black">
        Format cetak Epson LX310 · kertas NCR. Tanggal otomatis hari dibuat.
      </p>

      {error ? (
        <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-black">
          {error}
        </p>
      ) : null}

      <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={addSuratJalan}>
        <label className="block text-sm font-medium text-black">
          Nomor SJ
          <input
            readOnly
            value={form.nomor || "—"}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-black"
          />
          <span className="mt-1 block text-xs text-slate-600">
            Otomatis: SJ + tahun + bulan + urutan (contoh SJ2608001)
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
            Otomatis: tanggal hari surat jalan dibuat
          </span>
        </label>
        <Field
          label="Pengirim"
          value={form.pengirim}
          onChange={(v) => setForm({ ...form, pengirim: v })}
        />
        <Field
          label="Penerima (Kepada Yth)"
          value={form.penerima}
          onChange={(v) => setForm({ ...form, penerima: v })}
          placeholder={kontraktorNama || "Bapak / Ibu"}
        />
        <Field
          label="Kendaraan / plat"
          value={form.kendaraan}
          onChange={(v) => setForm({ ...form, kendaraan: v })}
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
            Tambah surat jalan
          </button>
        </div>
      </form>

      <ul className="mt-6 space-y-4">
        {list.length === 0 ? (
          <li className="text-sm text-slate-600">Belum ada surat jalan.</li>
        ) : null}
        {list.map((sj) => {
          const itemForm = itemForms[sj.id] ?? {
            item: "",
            ukuran: "",
            qty: "1",
          };
          const pdfLocked = Boolean(sj.pdf_dibuat_at);
          const printLocked = Boolean(sj.dicetak_at);
          const busy = busyId === sj.id;
          return (
            <li key={sj.id} className="rounded-xl border px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-black">
                    {sj.nomor} · {formatDate(sj.tanggal)}
                  </p>
                  <p className="text-xs text-slate-600">
                    {sj.pengirim || "—"} → {sj.penerima || kontraktorNama || "—"}
                    {sj.kendaraan ? ` · ${sj.kendaraan}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(["draft", "dikirim", "diterima"] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => updateStatus(sj.id, status)}
                      className={`rounded-lg border px-2 py-1 text-xs ${
                        sj.status === status
                          ? "border-slate-900 bg-slate-200"
                          : "border-slate-200 bg-white"
                      }`}
                    >
                      {labelStatusSuratJalan(status)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3 border-t border-slate-100 pt-3">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Item dikirim
                </p>
                <ul className="mt-2 space-y-1">
                  {sj.items.length === 0 ? (
                    <li className="text-xs text-slate-500">Belum ada item.</li>
                  ) : null}
                  {sj.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs"
                    >
                      <span>
                        {item.uraian}
                        {item.ukuran ? ` · ukuran ${item.ukuran}` : ""}
                        {" · qty "}
                        {item.qty}
                      </span>
                      <button
                        type="button"
                        className="text-rose-700 hover:underline"
                        onClick={() => removeItem(item.id)}
                      >
                        Hapus
                      </button>
                    </li>
                  ))}
                </ul>

                <div className="mt-3 grid gap-2 sm:grid-cols-4">
                  <label className="block text-xs font-medium sm:col-span-2">
                    Item
                    <input
                      className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                      value={itemForm.item}
                      placeholder="Nama barang (manual)"
                      onChange={(e) =>
                        setItemForms((prev) => ({
                          ...prev,
                          [sj.id]: { ...itemForm, item: e.target.value },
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
                          [sj.id]: { ...itemForm, ukuran: e.target.value },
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
                          [sj.id]: { ...itemForm, qty: e.target.value },
                        }))
                      }
                    />
                  </label>
                </div>
                <button
                  type="button"
                  className="mt-2 rounded-lg border border-slate-900 bg-slate-200 px-3 py-1.5 text-xs text-black"
                  onClick={() => addItem(sj.id)}
                >
                  Tambah item ke SJ
                </button>
              </div>

              <div className="mt-4 border-t border-slate-100 pt-3">
                <p className="text-xs font-medium text-black">
                  Preview · PDF · Cetak LX310 (NCR)
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Pilih printer Epson LX310 · kertas NCR continuous · skala 100% /
                  Actual size.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void generatePdf(sj)}
                    className="rounded-lg border border-slate-900 bg-slate-200 px-3 py-1.5 text-xs text-black disabled:opacity-60"
                  >
                    {busy ? "Menyiapkan…" : "Preview"}
                  </button>
                  {!pdfLocked ? (
                    <button
                      type="button"
                      disabled={busy || sj.items.length === 0}
                      onClick={() => void handleBuatPdf(sj)}
                      className="rounded-lg border border-slate-900 bg-white px-3 py-1.5 text-xs text-black disabled:opacity-60"
                    >
                      Buat PDF (1×)
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => runProtected(() => void unlockPdf(sj))}
                      className="rounded-lg border border-amber-700 bg-amber-100 px-3 py-1.5 text-xs text-black"
                    >
                      Buka kunci PDF
                    </button>
                  )}
                  {!printLocked ? (
                    <button
                      type="button"
                      disabled={busy || sj.items.length === 0}
                      onClick={() => void handleCetak(sj)}
                      className="rounded-lg border border-slate-900 bg-slate-900 px-3 py-1.5 text-xs text-white disabled:opacity-60"
                    >
                      Cetak LX310 (1×)
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => runProtected(() => void unlockPrint(sj))}
                      className="rounded-lg border border-amber-700 bg-amber-100 px-3 py-1.5 text-xs text-black"
                    >
                      Buka kunci cetak
                    </button>
                  )}
                </div>
                {pdfById[sj.id]?.url ? (
                  <iframe
                    title={`Preview surat jalan ${sj.nomor}`}
                    src={pdfById[sj.id]!.url}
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
