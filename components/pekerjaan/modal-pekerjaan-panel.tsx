"use client";

import { useMemo, useState } from "react";

import { MoneyInput } from "@/components/ui/money-input";
import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import { useProtectedAction } from "@/hooks/use-protected-action";
import type {
  BiayaBahanPekerjaan,
  OngkosTukangPekerjaan,
  StatusBiayaBahan,
} from "@/lib/database.types";
import { formatCurrency, todayLocalISO } from "@/lib/format";
import { hitungModalItem } from "@/lib/modal";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = {
  pekerjaanId: string;
  bahan: BiayaBahanPekerjaan[];
  ongkos: OngkosTukangPekerjaan[];
  onChange: () => void;
  onError?: (message: string | null) => void;
};

type KolomEntry = {
  id: string;
  kind: "bahan" | "ongkos";
  title: string;
  subtitle: string;
  allowEdit: boolean;
  allowRemove: boolean;
  onEdit: () => void;
  onRemove: () => void;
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
  status: "rencana" as StatusBiayaBahan,
  keterangan: "",
};

function statusOfOngkos(row: OngkosTukangPekerjaan): StatusBiayaBahan {
  return row.status === "dibeli" ? "dibeli" : "rencana";
}

export function ModalPekerjaanPanel({
  pekerjaanId,
  bahan,
  ongkos,
  onChange,
  onError,
}: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const runProtected = useProtectedAction();
  const { auditInsert, auditUpdate, canEdit, canDelete } = useEditAuth();
  const [bahanForm, setBahanForm] = useState(emptyBahan);
  const [tukangForm, setTukangForm] = useState(emptyTukang);
  const [editingBahanId, setEditingBahanId] = useState<string | null>(null);
  const [editingTukangId, setEditingTukangId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const ringkasan = useMemo(() => hitungModalItem(bahan, ongkos), [bahan, ongkos]);

  const bahanRab = useMemo(
    () => bahan.filter((row) => row.status === "rencana"),
    [bahan],
  );
  const bahanAktual = useMemo(
    () => bahan.filter((row) => row.status === "dibeli"),
    [bahan],
  );
  const ongkosRab = useMemo(
    () => ongkos.filter((row) => statusOfOngkos(row) === "rencana"),
    [ongkos],
  );
  const ongkosAktual = useMemo(
    () => ongkos.filter((row) => statusOfOngkos(row) === "dibeli"),
    [ongkos],
  );

  const totalRab =
    bahanRab.reduce((acc, row) => acc + Number(row.qty) * Number(row.harga_rencana), 0) +
    ongkosRab.reduce((acc, row) => acc + Number(row.jumlah), 0);
  const totalAktual =
    bahanAktual.reduce((acc, row) => acc + Number(row.qty) * Number(row.harga_beli), 0) +
    ongkosAktual.reduce((acc, row) => acc + Number(row.jumlah), 0);

  function resetBahanForm() {
    setBahanForm(emptyBahan);
    setEditingBahanId(null);
  }

  function resetTukangForm() {
    setTukangForm(emptyTukang);
    setEditingTukangId(null);
  }

  function startEditBahan(row: BiayaBahanPekerjaan) {
    setEditingTukangId(null);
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
    setEditingBahanId(null);
    setEditingTukangId(row.id);
    setTukangForm({
      uraian: row.uraian,
      jumlah: String(row.jumlah ?? 0),
      status: statusOfOngkos(row),
      keterangan: row.keterangan ?? "",
    });
    setOpen(true);
  }

  function setStatusBahan(status: StatusBiayaBahan) {
    setBahanForm((prev) => {
      if (status === "dibeli") {
        const hargaBeli =
          prev.harga_beli && Number(prev.harga_beli) > 0
            ? prev.harga_beli
            : prev.harga_rencana;
        return {
          ...prev,
          status,
          harga_beli: hargaBeli,
          tanggal_beli: prev.tanggal_beli || todayLocalISO(),
        };
      }
      return { ...prev, status };
    });
  }

  async function saveBahan(e: React.FormEvent) {
    e.preventDefault();
    const nama = bahanForm.nama_barang.trim();
    if (!nama) return;

    const hargaBeli =
      bahanForm.status === "dibeli" ? Number(bahanForm.harga_beli) || 0 : 0;
    let hargaRencana = Number(bahanForm.harga_rencana) || 0;
    if (bahanForm.status === "dibeli" && hargaRencana <= 0 && hargaBeli > 0) {
      hargaRencana = hargaBeli;
    }

    const satuanRaw = bahanForm.satuan.trim() || "pcs";
    const satuan = /^\d+[.,]?\d*$/.test(satuanRaw) ? "pcs" : satuanRaw;

    const fields = {
      nama_barang: nama,
      qty: Number(bahanForm.qty) || 0,
      satuan,
      harga_rencana: hargaRencana,
      harga_beli: hargaBeli,
      status: bahanForm.status,
      tanggal_beli:
        bahanForm.status === "dibeli" && bahanForm.tanggal_beli
          ? bahanForm.tanggal_beli
          : null,
      keterangan: bahanForm.keterangan.trim(),
    };

    const run = async () => {
      if (editingBahanId) {
        const current = bahan.find((b) => b.id === editingBahanId);
        if (current && !canEdit(current)) {
          onError?.(
            "Tidak bisa diubah (bukan milik Anda hari ini / tidak berwenang).",
          );
          return;
        }
        const { error: err } = await supabase
          .from("biaya_bahan_pekerjaan")
          .update({ ...fields, ...auditUpdate() })
          .eq("id", editingBahanId);
        if (err) {
          onError?.(err.message);
          return;
        }
      } else {
        const payload: import("@/lib/database.types").Database["public"]["Tables"]["biaya_bahan_pekerjaan"]["Insert"] =
          { ...fields, pekerjaan_id: pekerjaanId, ...auditInsert() };
        const { error: err } = await supabase.from("biaya_bahan_pekerjaan").insert(payload);
        if (err) {
          onError?.(err.message);
          return;
        }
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
      status: tukangForm.status,
      keterangan: tukangForm.keterangan.trim(),
    };

    const run = async () => {
      if (editingTukangId) {
        const current = ongkos.find((o) => o.id === editingTukangId);
        if (current && !canEdit(current)) {
          onError?.(
            "Tidak bisa diubah (bukan milik Anda hari ini / tidak berwenang).",
          );
          return;
        }
        const { error: err } = await supabase
          .from("ongkos_tukang_pekerjaan")
          .update({ ...fields, ...auditUpdate() })
          .eq("id", editingTukangId);
        if (err) {
          onError?.(err.message);
          return;
        }
      } else {
        const payload: import("@/lib/database.types").Database["public"]["Tables"]["ongkos_tukang_pekerjaan"]["Insert"] =
          { ...fields, pekerjaan_id: pekerjaanId, ...auditInsert() };
        const { error: err } = await supabase.from("ongkos_tukang_pekerjaan").insert(payload);
        if (err) {
          onError?.(err.message);
          return;
        }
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
      if (!canDelete) {
        onError?.("Hanya Pimpinan/Supervisor yang boleh menghapus.");
        return;
      }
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
      if (!canDelete) {
        onError?.("Hanya Pimpinan/Supervisor yang boleh menghapus.");
        return;
      }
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

  function entriesFor(
    bahanRows: BiayaBahanPekerjaan[],
    ongkosRows: OngkosTukangPekerjaan[],
    mode: "rab" | "aktual",
  ): KolomEntry[] {
    const bahanEntries: KolomEntry[] = bahanRows.map((row) => ({
      id: row.id,
      kind: "bahan",
      title: row.nama_barang,
      subtitle:
        mode === "rab"
          ? `Bahan · ${row.qty} ${row.satuan} · ${formatCurrency(Number(row.qty) * Number(row.harga_rencana))}`
          : `Bahan · ${row.qty} ${row.satuan} · ${formatCurrency(Number(row.qty) * Number(row.harga_beli))}${
              row.tanggal_beli ? ` · ${row.tanggal_beli}` : ""
            }`,
      allowEdit: canEdit(row),
      allowRemove: canDelete,
      onEdit: () => startEditBahan(row),
      onRemove: () => removeBahan(row.id),
    }));
    const ongkosEntries: KolomEntry[] = ongkosRows.map((row) => ({
      id: row.id,
      kind: "ongkos",
      title: row.uraian,
      subtitle: `Ongkos tukang · ${formatCurrency(Number(row.jumlah))}`,
      allowEdit: canEdit(row),
      allowRemove: canDelete,
      onEdit: () => startEditTukang(row),
      onRemove: () => removeTukang(row.id),
    }));
    return [...bahanEntries, ...ongkosEntries];
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-black">Modal (bahan & ongkos)</p>
          <p className="text-xs text-black">
            Modal aktual {formatCurrency(ringkasan.modal_aktual)} · Modal RAB{" "}
            {formatCurrency(ringkasan.modal_estimasi)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Modal ≠ harga jual. RAB / Aktual = bahan + ongkos sesuai opsi masing-masing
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
            <h4 className="text-sm font-semibold text-black">Bahan & ongkos tukang</h4>
            <div className="grid gap-3 sm:grid-cols-2">
              <ModalKolom
                title="RAB"
                emptyText="Belum ada item RAB."
                totalLabel="Total RAB"
                total={totalRab}
                entries={entriesFor(bahanRab, ongkosRab, "rab")}
              />
              <ModalKolom
                title="Aktual"
                emptyText="Belum ada item aktual."
                totalLabel="Total aktual"
                total={totalAktual}
                entries={entriesFor(bahanAktual, ongkosAktual, "aktual")}
              />
            </div>
          </div>

          <div className="space-y-3 border-t border-slate-200 pt-4">
            <h4 className="text-sm font-semibold text-black">Tambah / edit bahan</h4>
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
                  placeholder="pcs, batang, lembar..."
                  onChange={(e) => setBahanForm({ ...bahanForm, satuan: e.target.value })}
                />
              </label>
              <label className="block text-xs font-medium text-black sm:col-span-2">
                Opsi
                <select
                  className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                  value={bahanForm.status}
                  onChange={(e) => setStatusBahan(e.target.value as StatusBiayaBahan)}
                >
                  <option value="rencana">RAB</option>
                  <option value="dibeli">Aktual</option>
                </select>
              </label>
              {bahanForm.status === "rencana" ? (
                <div className="sm:col-span-2">
                  <MoneyInput
                    label="Harga RAB"
                    value={bahanForm.harga_rencana}
                    onChange={(v) => setBahanForm({ ...bahanForm, harga_rencana: v })}
                  />
                </div>
              ) : (
                <>
                  <MoneyInput
                    label="Harga aktual"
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
              )}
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
                  {editingBahanId
                    ? "Simpan bahan"
                    : bahanForm.status === "dibeli"
                      ? "Tambah bahan ke Aktual"
                      : "Tambah bahan ke RAB"}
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
            <h4 className="text-sm font-semibold text-black">Tambah / edit ongkos tukang</h4>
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
              <label className="block text-xs font-medium text-black">
                Opsi
                <select
                  className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                  value={tukangForm.status}
                  onChange={(e) =>
                    setTukangForm({
                      ...tukangForm,
                      status: e.target.value as StatusBiayaBahan,
                    })
                  }
                >
                  <option value="rencana">RAB</option>
                  <option value="dibeli">Aktual</option>
                </select>
              </label>
              <MoneyInput
                label="Jumlah (Rp)"
                value={tukangForm.jumlah}
                onChange={(v) => setTukangForm({ ...tukangForm, jumlah: v })}
              />
              <label className="block text-xs font-medium text-black sm:col-span-2">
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
                  {editingTukangId
                    ? "Simpan ongkos"
                    : tukangForm.status === "dibeli"
                      ? "Tambah ongkos ke Aktual"
                      : "Tambah ongkos ke RAB"}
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

function ModalKolom({
  title,
  emptyText,
  totalLabel,
  total,
  entries,
}: {
  title: string;
  emptyText: string;
  totalLabel: string;
  total: number;
  entries: KolomEntry[];
}) {
  return (
    <div className="flex flex-col rounded-lg border border-slate-200 bg-white p-2.5">
      <p className="text-xs font-semibold uppercase tracking-wide text-black">{title}</p>
      {entries.length === 0 ? (
        <p className="mt-2 flex-1 text-xs text-slate-500">{emptyText}</p>
      ) : (
        <ul className="mt-2 flex-1 space-y-2">
          {entries.map((entry) => (
            <li
              key={`${entry.kind}-${entry.id}`}
              className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-slate-100 bg-slate-50 px-2.5 py-2 text-xs"
            >
              <div className="min-w-0">
                <p className="font-medium text-black">{entry.title}</p>
                <p className="mt-0.5 tabular-nums text-slate-600">{entry.subtitle}</p>
              </div>
              <div className="flex gap-1">
                {entry.allowEdit ? (
                  <button
                    type="button"
                    onClick={entry.onEdit}
                    className="rounded border px-2 py-0.5"
                  >
                    Edit
                  </button>
                ) : null}
                {entry.allowRemove ? (
                  <button
                    type="button"
                    onClick={entry.onRemove}
                    className="rounded border border-rose-200 px-2 py-0.5 text-black"
                  >
                    Hapus
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 border-t border-slate-200 pt-2">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-xs font-medium text-slate-600">{totalLabel}</p>
          <p className="text-sm font-semibold tabular-nums text-black">
            {formatCurrency(total)}
          </p>
        </div>
      </div>
    </div>
  );
}
