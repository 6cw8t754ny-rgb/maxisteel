"use client";

import { useEffect, useMemo, useState } from "react";

import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import { InvoicePrintPanel } from "@/components/invoice/invoice-print-panel";
import { MoneyInput } from "@/components/ui/money-input";
import { useProtectedAction } from "@/hooks/use-protected-action";
import type {
  InvoicePenawaran,
  JenisInvoicePenawaran,
  SuratJalan,
} from "@/lib/database.types";
import { nextInvoiceNomor } from "@/lib/dokumen-nomor";
import { formatCurrency, formatDate, parseNumberId, todayLocalISO } from "@/lib/format";
import {
  labelJenisInvoice,
  labelStatusDokumen,
  nextNomorCicilanInvoice,
  nilaiDpDefault,
  nilaiPelunasanDariInvoice,
  nomorUrutCicilanInvoice,
} from "@/lib/penawaran";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = {
  penawaranId: string;
  penawaranNomor: string;
  penawaranNama: string;
  nilaiTotal: number;
  jumlahHarga?: number;
  diskon?: number;
  kontraktorNama: string;
  alamatProyek: string;
  invoices: InvoicePenawaran[];
  suratJalanOpts: Pick<SuratJalan, "id" | "nomor" | "tanggal">[];
  onChange: () => void;
  onError: (message: string | null) => void;
};

export function InvoicePenawaranBlocks({
  penawaranId,
  penawaranNomor,
  penawaranNama,
  nilaiTotal,
  jumlahHarga = 0,
  diskon = 0,
  kontraktorNama,
  alamatProyek,
  invoices,
  suratJalanOpts,
  onChange,
  onError,
}: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const runProtected = useProtectedAction();
  const { canManageInvoice, auditUpdate } = useEditAuth();
  const [busy, setBusy] = useState(false);
  const [jenis, setJenis] = useState<JenisInvoicePenawaran>("utama");
  const [nilai, setNilai] = useState(String(nilaiDpDefault(nilaiTotal)));
  const [keterangan, setKeterangan] = useState("");
  const [tanggalMasuk, setTanggalMasuk] = useState(todayLocalISO());
  const [sumber, setSumber] =
    useState<InvoicePenawaran["sumber"]>("penawaran");
  const [suratJalanId, setSuratJalanId] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNilai, setEditNilai] = useState("");
  const [editTanggal, setEditTanggal] = useState(todayLocalISO());
  const [editKeterangan, setEditKeterangan] = useState("");

  const adaDp = invoices.some((i) => i.jenis === "utama");
  const adaPelunasan = invoices.some((i) => i.jenis === "pelunasan");
  const nextCicilan = nextNomorCicilanInvoice(invoices);
  const jenisOpsi = useMemo(
    () => [
      { value: "utama" as const, label: "Pembayaran DP" },
      { value: "cicilan" as const, label: `Cicilan ${nextCicilan}` },
      { value: "pelunasan" as const, label: "Pelunasan" },
    ],
    [nextCicilan],
  );
  const dpDefault = nilaiDpDefault(nilaiTotal);
  // Sisa belum ditagih di invoice = total − DP − cicilan (juga saran cicilan)
  const sisaBelumDitagih = nilaiPelunasanDariInvoice(nilaiTotal, invoices);
  const pelunasanDefault = sisaBelumDitagih;

  const sorted = useMemo(
    () =>
      [...invoices].sort(
        (a, b) =>
          a.tanggal.localeCompare(b.tanggal) ||
          a.created_at.localeCompare(b.created_at),
      ),
    [invoices],
  );

  useEffect(() => {
    if (jenis === "utama") setNilai(String(dpDefault));
    else if (jenis === "pelunasan") setNilai(String(pelunasanDefault));
    else setNilai(String(sisaBelumDitagih)); // cicilan: saran sisa setelah DP
  }, [jenis, dpDefault, pelunasanDefault, sisaBelumDitagih]);

  function mulaiEdit(row: InvoicePenawaran) {
    if (!canManageInvoice) {
      onError("Hanya Pimpinan/Asisten yang boleh mengedit invoice.");
      return;
    }
    setEditingId(row.id);
    setEditNilai(String(Number(row.nilai) || 0));
    setEditTanggal(row.tanggal || todayLocalISO());
    setEditKeterangan(row.keterangan || "");
    onError(null);
  }

  async function simpanEdit() {
    if (!canManageInvoice || !editingId) {
      onError("Hanya Pimpinan/Asisten yang boleh mengedit invoice.");
      return;
    }
    const nilaiSimpan = parseNumberId(editNilai);
    if (nilaiSimpan <= 0) {
      onError("Nilai invoice harus lebih dari 0.");
      return;
    }
    if (!editTanggal) {
      onError("Isi tanggal masuk.");
      return;
    }
    setBusy(true);
    onError(null);
    try {
      const { error: err } = await supabase
        .from("invoice_penawaran")
        .update({
          nilai: nilaiSimpan,
          tanggal: editTanggal,
          keterangan: editKeterangan.trim(),
          // Setelah diedit, kunci PDF/cetak dibuka agar bisa diterbitkan ulang
          pdf_dibuat_at: null,
          dicetak_at: null,
          ...auditUpdate(),
        })
        .eq("id", editingId);
      if (err) {
        onError(err.message);
        return;
      }
      setEditingId(null);
      onChange();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Gagal menyimpan invoice");
    } finally {
      setBusy(false);
    }
  }

  async function hapusInvoice(row: InvoicePenawaran) {
    if (!canManageInvoice) {
      onError("Hanya Pimpinan/Asisten yang boleh menghapus invoice.");
      return;
    }
    const urutan = nomorUrutCicilanInvoice(invoices, row.id);
    const label = labelJenisInvoice(row.jenis, urutan);
    const ok = window.confirm(
      `Hapus invoice ${row.nomor} (${label})?\n\nTindakan ini tidak bisa dibatalkan.`,
    );
    if (!ok) return;
    setBusy(true);
    onError(null);
    try {
      const { error: err } = await supabase
        .from("invoice_penawaran")
        .delete()
        .eq("id", row.id);
      if (err) {
        onError(err.message);
        return;
      }
      if (editingId === row.id) setEditingId(null);
      onChange();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Gagal menghapus invoice");
    } finally {
      setBusy(false);
    }
  }

  async function buatInvoice() {
    if (jenis === "utama" && adaDp) {
      onError("Invoice Pembayaran DP sudah ada (hanya 1×).");
      return;
    }
    if (jenis === "pelunasan" && adaPelunasan) {
      onError("Invoice Pembayaran Pelunasan sudah ada (hanya 1×).");
      return;
    }
    if (sumber === "surat_jalan" && !suratJalanId) {
      onError("Pilih nomor surat jalan sebagai sumber invoice.");
      return;
    }
    const nilaiSimpan =
      jenis === "pelunasan" ? pelunasanDefault : parseNumberId(nilai);
    if (
      (jenis === "utama" || jenis === "cicilan") &&
      nilaiSimpan <= 0
    ) {
      onError(
        jenis === "utama"
          ? "Isi nilai DP yang ditagih."
          : "Isi nilai cicilan yang ditagih.",
      );
      return;
    }
    if (jenis === "pelunasan" && pelunasanDefault <= 0) {
      onError("Tidak ada sisa tagihan untuk pelunasan.");
      return;
    }
    setBusy(true);
    onError(null);
    try {
      const tanggal = tanggalMasuk || todayLocalISO();
      const nomor = await nextInvoiceNomor(supabase, tanggal);
      const { error: err } = await supabase.from("invoice_penawaran").insert({
        penawaran_id: penawaranId,
        jenis,
        nomor,
        tanggal,
        nilai: nilaiSimpan,
        status: "terbit",
        keterangan: keterangan.trim(),
        sumber,
        surat_jalan_id: sumber === "surat_jalan" ? suratJalanId || null : null,
      });
      if (err) {
        onError(err.message);
        return;
      }
      setKeterangan("");
      setTanggalMasuk(todayLocalISO());
      setSumber("penawaran");
      setSuratJalanId("");
      if (jenis === "utama" || jenis === "pelunasan") {
        setJenis("cicilan");
      }
      onChange();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Gagal membuat invoice");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border bg-white p-5 shadow-sm">
      <div>
        <h3 className="font-semibold text-black">Invoice</h3>
        <p className="mt-1 text-sm text-slate-600">
          Urutan: Pembayaran DP → Cicilan 1, 2, … → Pelunasan. Tanggal = tanggal
          masuk/tagihan.
          {canManageInvoice
            ? " Pimpinan/Asisten bisa mengedit tanggal/nilai atau menghapus invoice yang sudah diinput."
            : ""}
        </p>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-100">
        <table className="w-full min-w-[640px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-2 font-medium">Nomor</th>
              <th className="px-3 py-2 font-medium">Tanggal masuk</th>
              <th className="px-3 py-2 font-medium">Jenis</th>
              <th className="px-3 py-2 font-medium text-right">Nilai</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">PDF / Cetak</th>
              {canManageInvoice ? (
                <th className="px-3 py-2 font-medium text-right">Aksi</th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 ? (
              <tr>
                <td
                  colSpan={canManageInvoice ? 7 : 6}
                  className="px-3 py-6 text-center text-slate-500"
                >
                  Belum ada invoice.
                </td>
              </tr>
            ) : null}
            {sorted.map((row) => {
              const urutan = nomorUrutCicilanInvoice(invoices, row.id);
              const isEditing = editingId === row.id;
              return (
              <tr key={row.id} className="border-b border-slate-100 last:border-0">
                <td className="px-3 py-2 font-medium text-black">{row.nomor}</td>
                <td className="px-3 py-2 text-black">{formatDate(row.tanggal)}</td>
                <td className="px-3 py-2 text-black">
                  {labelJenisInvoice(row.jenis, urutan)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-black">
                  {formatCurrency(Number(row.nilai))}
                </td>
                <td className="px-3 py-2 text-black">
                  {labelStatusDokumen(row.status)}
                </td>
                <td className="px-3 py-2 text-xs text-slate-600">
                  {row.pdf_dibuat_at ? "PDF ✓" : "PDF —"}
                  {" · "}
                  {row.dicetak_at ? "Cetak ✓" : "Cetak —"}
                </td>
                {canManageInvoice ? (
                  <td className="px-3 py-2 text-right">
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        className="text-xs text-slate-700 hover:underline disabled:opacity-50"
                        onClick={() =>
                          isEditing
                            ? setEditingId(null)
                            : runProtected(() => mulaiEdit(row))
                        }
                      >
                        {isEditing ? "Batal" : "Edit"}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        className="text-xs text-rose-700 hover:underline disabled:opacity-50"
                        onClick={() =>
                          runProtected(() => void hapusInvoice(row))
                        }
                      >
                        Hapus
                      </button>
                    </div>
                  </td>
                ) : null}
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {sorted.map((row) => {
        const urutan = nomorUrutCicilanInvoice(invoices, row.id);
        const jenisLabel = labelJenisInvoice(row.jenis, urutan);
        const isEditing = editingId === row.id;
        return (
        <div
          key={`print-${row.id}`}
          className="rounded-xl border border-slate-100 px-3 py-3"
        >
          <p className="text-sm text-black">
            <strong>{row.nomor}</strong> · {jenisLabel} · masuk{" "}
            {formatDate(row.tanggal)} · sumber{" "}
            {row.sumber === "surat_jalan"
              ? "SJ"
              : `Penawaran ${penawaranNomor || "—"}`}
          </p>

          {isEditing && canManageInvoice ? (
            <form
              className="mt-3 grid gap-3 rounded-xl border border-amber-200 bg-amber-50/60 p-4 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                runProtected(() => void simpanEdit());
              }}
            >
              <p className="text-sm text-black sm:col-span-2">
                Edit invoice — ubah tanggal masuk / nilai. Setelah disimpan,
                kunci PDF/cetak dibuka ulang.
              </p>
              <label className="block text-sm font-medium text-black">
                Tanggal masuk
                <input
                  type="date"
                  className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                  value={editTanggal}
                  onChange={(e) => setEditTanggal(e.target.value)}
                  required
                />
              </label>
              <div>
                <MoneyInput
                  label="Nilai (Rp)"
                  value={editNilai}
                  onChange={setEditNilai}
                />
              </div>
              <label className="block text-sm font-medium text-black sm:col-span-2">
                Keterangan
                <input
                  className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                  value={editKeterangan}
                  onChange={(e) => setEditKeterangan(e.target.value)}
                />
              </label>
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl border border-slate-900 bg-slate-200 px-4 py-2 text-sm text-black disabled:opacity-50"
                >
                  {busy ? "Menyimpan…" : "Simpan perubahan"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm text-black disabled:opacity-50"
                  onClick={() => setEditingId(null)}
                >
                  Batal
                </button>
              </div>
            </form>
          ) : null}

          <InvoicePrintPanel
            penawaranId={penawaranId}
            penawaranNomor={penawaranNomor}
            invoice={row}
            invoices={invoices}
            penawaranNama={penawaranNama}
            nilaiTotal={nilaiTotal}
            jumlahHarga={jumlahHarga}
            diskon={diskon}
            kontraktorNama={kontraktorNama}
            alamatProyek={alamatProyek}
            onInvoiceChange={() => onChange()}
          />
        </div>
        );
      })}

      <form
        className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          runProtected(() => void buatInvoice());
        }}
      >
        <label className="block text-sm font-medium text-black sm:col-span-2">
          Jenis pembayaran
          <select
            className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
            value={jenis}
            onChange={(e) =>
              setJenis(e.target.value as JenisInvoicePenawaran)
            }
          >
            {jenisOpsi.map((opt) => {
              const disabled =
                (opt.value === "utama" && adaDp) ||
                (opt.value === "pelunasan" && adaPelunasan);
              return (
                <option key={opt.value} value={opt.value} disabled={disabled}>
                  {opt.label}
                  {disabled ? " (sudah ada)" : ""}
                </option>
              );
            })}
          </select>
        </label>
        <div className="space-y-1">
          <MoneyInput
            label="Nilai (Rp)"
            value={nilai}
            onChange={setNilai}
            disabled={jenis === "pelunasan"}
          />
          {jenis === "utama" ? (
            <p className="text-xs text-slate-500">
              Isi manual. Saran default 50%: {formatCurrency(dpDefault)}.
            </p>
          ) : null}
          {jenis === "cicilan" ? (
            <p className="text-xs text-slate-500">
              Saran = sisa setelah invoice DP/cicilan sebelumnya (
              {formatCurrency(sisaBelumDitagih)}). Bisa diubah manual.
            </p>
          ) : null}
          {jenis === "pelunasan" ? (
            <p className="text-xs text-slate-500">
              Otomatis sisa: total − DP − cicilan (
              {formatCurrency(pelunasanDefault)}).
            </p>
          ) : null}
        </div>
        <label className="block text-sm font-medium text-black">
          Tanggal masuk
          <input
            type="date"
            className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
            value={tanggalMasuk}
            onChange={(e) => setTanggalMasuk(e.target.value)}
            required
          />
        </label>
        <label className="block text-sm font-medium text-black">
          Sumber
          <select
            className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
            value={sumber}
            onChange={(e) => {
              const v = e.target.value as InvoicePenawaran["sumber"];
              setSumber(v);
              if (v !== "surat_jalan") setSuratJalanId("");
            }}
          >
            <option value="penawaran">
              No. penawaran ({penawaranNomor || "—"})
            </option>
            <option value="surat_jalan">No. surat jalan</option>
          </select>
        </label>
        {sumber === "surat_jalan" ? (
          <label className="block text-sm font-medium text-black sm:col-span-2">
            Nomor surat jalan
            <select
              className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
              value={suratJalanId}
              required
              onChange={(e) => setSuratJalanId(e.target.value)}
            >
              <option value="">— Pilih SJ —</option>
              {suratJalanOpts.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nomor} · {formatDate(s.tanggal)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="block text-sm font-medium text-black sm:col-span-2">
          Keterangan
          <input
            className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
            value={keterangan}
            onChange={(e) => setKeterangan(e.target.value)}
          />
        </label>
        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={
              busy ||
              (jenis === "utama" && adaDp) ||
              (jenis === "pelunasan" && adaPelunasan)
            }
            className="rounded-xl border border-slate-900 bg-slate-200 px-4 py-2 text-sm text-black disabled:opacity-50"
          >
            Tambah invoice
          </button>
        </div>
      </form>
    </section>
  );
}
