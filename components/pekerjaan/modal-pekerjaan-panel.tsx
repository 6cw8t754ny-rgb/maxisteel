"use client";

import { useMemo, useState } from "react";

import { MoneyInput } from "@/components/ui/money-input";
import { useProtectedAction } from "@/hooks/use-protected-action";
import type {
  BiayaBahanPekerjaan,
  OngkosTukangPekerjaan,
  StatusBiayaBahan,
} from "@/lib/database.types";
import { formatCurrency } from "@/lib/format";
import { hitungModalItem } from "@/lib/modal";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = {
  pekerjaanId: string;
  bahan: BiayaBahanPekerjaan[];
  ongkos: OngkosTukangPekerjaan[];
  onChange: () => void;
  onError?: (message: string | null) => void;
};

const emptyBahan = {
  nama_barang: "",
  qty: "1",
  satuan: "pcs",
  harga_rencana: "",
  harga_beli: "",
  status: "rencana" as StatusBiayaBahan,
  tanggal_beli: "",
  keterangan: "",
};

const emptyTukang = {
  uraian: "",
  jumlah: "",
  keterangan: "",
};

export function ModalPekerjaanPanel({
  pekerjaanId,
  bahan,
  ongkos,
  onChange,
  onError,
}: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const runProtected = useProtectedAction();
  const [bahanForm, setBahanForm] = useState(emptyBahan);
  const [tukangForm, setTukangForm] = useState(emptyTukang);
  const [editingBahanId, setEditingBahanId] = useState<string | null>(null);
  const [editingTukangId, setEditingTukangId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const ringkasan = useMemo(() => hitungModalItem(bahan, ongkos), [bahan, ongkos]);

  function resetBahanForm() {
    setBahanForm(emptyBahan);
    setEditingBahanId(null);
  }

  function resetTukangForm() {
    setTukangForm(emptyTukang);
    setEditingTukangId(null);
  }

  function startEditBahan(row: BiayaBahanPekerjaan) {
    setEditingBahanId(row.id);
    setBahanForm({
      nama_barang: row.nama_barang,
      qty: String(row.qty ?? 0),
      satuan: row.satuan || "pcs",
      harga_rencana: String(row.harga_rencana ?? 0),
      harga_beli: String(row.harga_beli ?? 0),
      status: row.status,
      tanggal_beli: row.tanggal_beli ?? "",
      keterangan: row.keterangan ?? "",
    });
    setOpen(true);
  }

  function startEditTukang(row: OngkosTukangPekerjaan) {
    setEditingTukangId(row.id);
    setTukangForm({
      uraian: row.uraian,
      jumlah: String(row.jumlah ?? 0),
      keterangan: row.keterangan ?? "",
    });
    setOpen(true);
  }

  async function saveBahan(e: React.FormEvent) {
    e.preventDefault();
    const nama = bahanForm.nama_barang.trim();
    if (!nama) return;

    const fields = {
      nama_barang: nama,
      qty: Number(bahanForm.qty) || 0,
      satuan: bahanForm.satuan.trim() || "pcs",
      harga_rencana: Number(bahanForm.harga_rencana) || 0,
      harga_beli:
        bahanForm.status === "dibeli" ? Number(bahanForm.harga_beli) || 0 : 0,
      status: bahanForm.status,
      tanggal_beli:
        bahanForm.status === "dibeli" && bahanForm.tanggal_beli
          ? bahanForm.tanggal_beli
          : null,
      keterangan: bahanForm.keterangan.trim(),
    };

    const run = async () => {
      const result = editingBahanId
        ? await supabase
            .from("biaya_bahan_pekerjaan")
            .update(fields)
            .eq("id", editingBahanId)
        : await supabase
            .from("biaya_bahan_pekerjaan")
            .insert({ ...fields, pekerjaan_id: pekerjaanId });

      if (result.error) {
        onError?.(result.error.message);
        return;
      }
      onError?.(null);
      resetBahanForm();
      onChange();
    };

    if (editingBahanId) runProtected(run);
    else void run();
  }

  async function saveTukang(e: React.FormEvent) {
    e.preventDefault();
    const uraian = tukangForm.uraian.trim();
    if (!uraian) return;

    const fields = {
      uraian,
      jumlah: Number(tukangForm.jumlah) || 0,
      keterangan: tukangForm.keterangan.trim(),
    };

    const run = async () => {
      const result = editingTukangId
        ? await supabase
            .from("ongkos_tukang_pekerjaan")
            .update(fields)
            .eq("id", editingTukangId)
        : await supabase
            .from("ongkos_tukang_pekerjaan")
            .insert({ ...fields, pekerjaan_id: pekerjaanId });

      if (result.error) {
        onError?.(result.error.message);
        return;
      }
      onError?.(null);
      resetTukangForm();
      onChange();
    };

    if (editingTukangId) runProtected(run);
    else void run();
  }

  async function removeBahan(id: string) {
    runProtected(async () => {
      if (!confirm("Hapus baris bahan ini?")) return;
      const { error: err } = await supabase
        .from("biaya_bahan_pekerjaan")
        .delete()
        .eq("id", id);
      if (err) {
        onError?.(err.message);
        return;
      }
      onError?.(null);
      if (editingBahanId === id) resetBahanForm();
      onChange();
    });
  }

  async function removeTukang(id: string) {
    runProtected(async () => {
      if (!confirm("Hapus ongkos tukang ini?")) return;
      const { error: err } = await supabase
        .from("ongkos_tukang_pekerjaan")
        .delete()
        .eq("id", id);
      if (err) {
        onError?.(err.message);
        return;
      }
      onError?.(null);
      if (editingTukangId === id) resetTukangForm();
      onChange();
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-black">Modal (bahan & ongkos)</p>
          <p className="text-xs text-black">
            Aktual {formatCurrency(ringkasan.modal_aktual)} · Estimasi{" "}
            {formatCurrency(ringkasan.modal_estimasi)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="rounded-lg border px-3 py-1 text-xs"
        >
          {open ? "Tutup" : "Kelola"}
        </button>
      </div>

      {open ? (
        <div className="space-y-5 rounded-xl border border-slate-100 bg-slate-50 p-3">
          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-black">Bahan</h4>
            {bahan.length === 0 ? (
              <p className="text-xs text-slate-600">Belum ada bahan.</p>
            ) : (
              <ul className="space-y-2">
                {bahan.map((row) => (
                  <li
                    key={row.id}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-black">{row.nama_barang}</p>
                      <p className="mt-0.5 text-slate-600">
                        {row.qty} {row.satuan} · rencana{" "}
                        {formatCurrency(Number(row.qty) * Number(row.harga_rencana))}
                        {row.status === "dibeli"
                          ? ` · beli ${formatCurrency(Number(row.qty) * Number(row.harga_beli))}`
                          : ""}
                        {" · "}
                        {row.status === "dibeli" ? "Dibeli" : "Rencana"}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => startEditBahan(row)}
                        className="rounded border px-2 py-0.5"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => removeBahan(row.id)}
                        className="rounded border border-rose-200 px-2 py-0.5 text-black"
                      >
                        Hapus
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <form className="grid gap-2 sm:grid-cols-2" onSubmit={saveBahan}>
              <label className="block text-xs font-medium text-black sm:col-span-2">
                Nama barang
                <input
                  required
                  className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                  value={bahanForm.nama_barang}
                  onChange={(e) =>
                    setBahanForm({ ...bahanForm, nama_barang: e.target.value })
                  }
                />
              </label>
              <label className="block text-xs font-medium text-black">
                Qty
                <input
                  required
                  type="number"
                  min={0}
                  step="any"
                  className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm tabular-nums"
                  value={bahanForm.qty}
                  onChange={(e) => setBahanForm({ ...bahanForm, qty: e.target.value })}
                />
              </label>
              <label className="block text-xs font-medium text-black">
                Satuan
                <input
                  className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                  value={bahanForm.satuan}
                  onChange={(e) => setBahanForm({ ...bahanForm, satuan: e.target.value })}
                />
              </label>
              <MoneyInput
                label="Harga rencana / satuan"
                value={bahanForm.harga_rencana}
                onChange={(v) => setBahanForm({ ...bahanForm, harga_rencana: v })}
              />
              <label className="block text-xs font-medium text-black">
                Status
                <select
                  className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                  value={bahanForm.status}
                  onChange={(e) =>
                    setBahanForm({
                      ...bahanForm,
                      status: e.target.value as StatusBiayaBahan,
                    })
                  }
                >
                  <option value="rencana">Rencana</option>
                  <option value="dibeli">Dibeli</option>
                </select>
              </label>
              {bahanForm.status === "dibeli" ? (
                <>
                  <MoneyInput
                    label="Harga beli / satuan"
                    value={bahanForm.harga_beli}
                    onChange={(v) => setBahanForm({ ...bahanForm, harga_beli: v })}
                  />
                  <label className="block text-xs font-medium text-black">
                    Tanggal beli
                    <input
                      type="date"
                      className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                      value={bahanForm.tanggal_beli}
                      onChange={(e) =>
                        setBahanForm({ ...bahanForm, tanggal_beli: e.target.value })
                      }
                    />
                  </label>
                </>
              ) : null}
              <label className="block text-xs font-medium text-black sm:col-span-2">
                Keterangan
                <input
                  className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                  value={bahanForm.keterangan}
                  onChange={(e) =>
                    setBahanForm({ ...bahanForm, keterangan: e.target.value })
                  }
                />
              </label>
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <button
                  type="submit"
                  className="rounded-lg border border-slate-900 bg-slate-200 px-3 py-1.5 text-xs text-black"
                >
                  {editingBahanId ? "Simpan bahan" : "Tambah bahan"}
                </button>
                {editingBahanId ? (
                  <button
                    type="button"
                    onClick={resetBahanForm}
                    className="rounded-lg border px-3 py-1.5 text-xs"
                  >
                    Batal
                  </button>
                ) : null}
              </div>
            </form>
          </div>

          <div className="space-y-3 border-t border-slate-200 pt-4">
            <h4 className="text-sm font-semibold text-black">Ongkos tukang</h4>
            {ongkos.length === 0 ? (
              <p className="text-xs text-slate-600">Belum ada ongkos tukang.</p>
            ) : (
              <ul className="space-y-2">
                {ongkos.map((row) => (
                  <li
                    key={row.id}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-black">{row.uraian}</p>
                      <p className="mt-0.5 tabular-nums text-slate-600">
                        {formatCurrency(Number(row.jumlah))}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => startEditTukang(row)}
                        className="rounded border px-2 py-0.5"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => removeTukang(row.id)}
                        className="rounded border border-rose-200 px-2 py-0.5 text-black"
                      >
                        Hapus
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <form className="grid gap-2 sm:grid-cols-2" onSubmit={saveTukang}>
              <label className="block text-xs font-medium text-black sm:col-span-2">
                Uraian
                <input
                  required
                  className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                  value={tukangForm.uraian}
                  placeholder="Mis. Las, finishing"
                  onChange={(e) => setTukangForm({ ...tukangForm, uraian: e.target.value })}
                />
              </label>
              <MoneyInput
                label="Jumlah (Rp)"
                value={tukangForm.jumlah}
                onChange={(v) => setTukangForm({ ...tukangForm, jumlah: v })}
              />
              <label className="block text-xs font-medium text-black">
                Keterangan
                <input
                  className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                  value={tukangForm.keterangan}
                  onChange={(e) =>
                    setTukangForm({ ...tukangForm, keterangan: e.target.value })
                  }
                />
              </label>
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <button
                  type="submit"
                  className="rounded-lg border border-slate-900 bg-slate-200 px-3 py-1.5 text-xs text-black"
                >
                  {editingTukangId ? "Simpan ongkos" : "Tambah ongkos"}
                </button>
                {editingTukangId ? (
                  <button
                    type="button"
                    onClick={resetTukangForm}
                    className="rounded-lg border px-3 py-1.5 text-xs"
                  >
                    Batal
                  </button>
                ) : null}
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
