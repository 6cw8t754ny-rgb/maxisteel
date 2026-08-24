"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import { useProtectedAction } from "@/hooks/use-protected-action";
import type { BahanMaster, StokMutasi } from "@/lib/database.types";
import {
  keyBahanNamaUkuran,
  parseExcelColumnPaste,
} from "@/lib/excel-paste";
import {
  formatCurrency,
  formatDate,
  formatQty,
  parseQty,
} from "@/lib/format";
import {
  bangunKartuStok,
  labelJenisMutasi,
  labelNilaiStok,
  labelQtyMutasi,
  labelStatusStok,
  ringkasStok,
  type StokKartu,
} from "@/lib/stok";
import {
  labelSumberMutasi,
  listPoItemBelumTerpetakan,
} from "@/lib/stok-sync";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = {
  initialBahan: BahanMaster[];
  initialMutasi: StokMutasi[];
};

type UnmatchedPo = {
  po_nomor: string;
  uraian: string;
  ukuran: string;
  qty: number;
};

type ColPasteBoxProps = {
  label: string;
  value: string;
  placeholder: string;
  onChange: (v: string) => void;
  rows?: number;
};

function ColPasteBox({
  label,
  value,
  placeholder,
  onChange,
  rows = 6,
}: ColPasteBoxProps) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-2">
      <p className="text-[11px] font-medium text-black">{label}</p>
      <textarea
        className="mt-1 w-full rounded border border-slate-200 px-1.5 py-1 font-mono text-[11px] leading-4 text-black"
        rows={rows}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

export function StokBahanPanel({ initialBahan, initialMutasi }: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const runProtected = useProtectedAction();
  const { canManageStok, auditInsert, auditUpdate } = useEditAuth();

  const [bahan, setBahan] = useState<BahanMaster[]>(initialBahan);
  const [mutasi, setMutasi] = useState<StokMutasi[]>(initialMutasi);
  const [unmatchedPo, setUnmatchedPo] = useState<UnmatchedPo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cari, setCari] = useState("");
  const [filterStatus, setFilterStatus] = useState<
    "semua" | "menipis" | "habis"
  >("semua");

  const [colNama, setColNama] = useState("");
  const [colUkuran, setColUkuran] = useState("");
  const [colSatuan, setColSatuan] = useState("");
  const [colStokMin, setColStokMin] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    nama: "",
    ukuran: "",
    satuan: "pcs",
    stok_min: "0",
  });

  const load = useCallback(async () => {
    const [bRes, mRes] = await Promise.all([
      supabase
        .from("bahan_master")
        .select("*")
        .order("nama", { ascending: true }),
      supabase
        .from("stok_mutasi")
        .select("*")
        .order("tanggal", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(500),
    ]);
    if (bRes.error) {
      setError(bRes.error.message);
      return;
    }
    if (mRes.error) {
      setError(mRes.error.message);
      return;
    }
    setBahan((bRes.data ?? []) as BahanMaster[]);
    setMutasi((mRes.data ?? []) as StokMutasi[]);
    try {
      setUnmatchedPo(await listPoItemBelumTerpetakan(supabase));
    } catch {
      setUnmatchedPo([]);
    }
    setError(null);
  }, [supabase]);

  useEffect(() => {
    const ch = supabase
      .channel("stok-bahan")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "bahan_master" },
        () => void load(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "stok_mutasi" },
        () => void load(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [supabase, load]);

  const kartuSemua = useMemo(
    () => bangunKartuStok(bahan, mutasi),
    [bahan, mutasi],
  );
  const ringkas = useMemo(() => ringkasStok(kartuSemua), [kartuSemua]);

  const kartu = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return kartuSemua.filter((k) => {
      if (filterStatus === "menipis" && k.status !== "menipis") return false;
      if (filterStatus === "habis" && k.status !== "habis") return false;
      if (!q) return true;
      return (
        k.bahan.nama.toLowerCase().includes(q) ||
        k.bahan.ukuran.toLowerCase().includes(q) ||
        k.bahan.satuan.toLowerCase().includes(q)
      );
    });
  }, [kartuSemua, cari, filterStatus]);

  const mutasiTampil = useMemo(() => {
    const map = Object.fromEntries(bahan.map((b) => [b.id, b]));
    return mutasi.slice(0, 40).map((m) => ({
      ...m,
      bahan: map[m.bahan_id] ?? null,
    }));
  }, [mutasi, bahan]);

  const bahanByKey = useMemo(() => {
    const map = new Map<string, BahanMaster>();
    for (const b of bahan) {
      if (!b.aktif) continue;
      map.set(keyBahanNamaUkuran(b.nama, b.ukuran || ""), b);
    }
    return map;
  }, [bahan]);

  async function simpanMasterMulti(e: React.FormEvent) {
    e.preventDefault();
    if (!canManageStok) {
      setError("Hanya Pimpinan/Asisten yang boleh menambah bahan.");
      return;
    }
    const names = parseExcelColumnPaste(colNama);
    const ukurans = parseExcelColumnPaste(colUkuran);
    const satuans = parseExcelColumnPaste(colSatuan);
    const mins = parseExcelColumnPaste(colStokMin);
    const n = Math.max(
      names.length,
      ukurans.length,
      satuans.length,
      mins.length,
    );

    const siap: {
      nama: string;
      ukuran: string;
      satuan: string;
      stok_min: number;
    }[] = [];
    const seen = new Set<string>();

    for (let i = 0; i < n; i++) {
      const nama = (names[i] || "").trim();
      if (!nama) continue;
      const ukuran = (ukurans[i] || "").trim();
      const satuanRaw = (satuans[i] || "pcs").trim() || "pcs";
      const satuan = /^\d+[.,]?\d*$/.test(satuanRaw) ? "pcs" : satuanRaw;
      const key = keyBahanNamaUkuran(nama, ukuran);
      if (seen.has(key)) {
        setError(`Duplikat di daftar: "${nama}"${ukuran ? ` · ${ukuran}` : ""}`);
        return;
      }
      seen.add(key);
      if (bahanByKey.has(key)) {
        setError(
          `Sudah ada di katalog: "${nama}"${ukuran ? ` · ${ukuran}` : ""}`,
        );
        return;
      }
      siap.push({
        nama,
        ukuran,
        satuan,
        stok_min: Math.max(0, parseQty(mins[i] || "0")),
      });
    }

    if (siap.length === 0) {
      setError("Tempel minimal kolom Nama, lalu simpan.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const audit = auditInsert();
      const { error: err } = await supabase.from("bahan_master").insert(
        siap.map((row) => ({
          nama: row.nama,
          ukuran: row.ukuran,
          satuan: row.satuan,
          stok_min: row.stok_min,
          harga_acuan: 0,
          ...audit,
        })),
      );
      if (err) {
        setError(err.message);
        return;
      }
      setColNama("");
      setColUkuran("");
      setColSatuan("");
      setColStokMin("");
      await load();
    } finally {
      setBusy(false);
    }
  }

  function mulaiEdit(row: BahanMaster) {
    setEditingId(row.id);
    setEditForm({
      nama: row.nama,
      ukuran: row.ukuran || "",
      satuan: row.satuan || "pcs",
      stok_min: formatQty(row.stok_min),
    });
  }

  async function simpanEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!canManageStok || !editingId) return;
    const nama = editForm.nama.trim();
    if (!nama) {
      setError("Isi nama bahan.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error: err } = await supabase
        .from("bahan_master")
        .update({
          nama,
          ukuran: editForm.ukuran.trim(),
          satuan: editForm.satuan.trim() || "pcs",
          stok_min: Math.max(0, parseQty(editForm.stok_min)),
          ...auditUpdate(),
        })
        .eq("id", editingId);
      if (err) {
        setError(err.message);
        return;
      }
      setEditingId(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function nonaktifkan(row: BahanMaster) {
    if (!canManageStok) return;
    if (!confirm(`Nonaktifkan "${row.nama}" dari katalog stok?`)) return;
    setBusy(true);
    setError(null);
    try {
      const { error: err } = await supabase
        .from("bahan_master")
        .update({ aktif: false, ...auditUpdate() })
        .eq("id", row.id);
      if (err) {
        setError(err.message);
        return;
      }
      if (editingId === row.id) setEditingId(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  function statusClass(status: StokKartu["status"]) {
    if (status === "habis") return "text-rose-700";
    if (status === "menipis") return "text-amber-700";
    return "text-emerald-700";
  }

  return (
    <div className="space-y-6">
      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-black">
          {error}
        </p>
      ) : null}

      <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
        Nilai stok memakai harga beli aktual per batch (FIFO): keluar memotong
        pembelian tertua dulu. Kolom harga = harga beli terakhir. Isi{" "}
        <span className="font-medium text-black">harga satuan</span> di setiap
        baris PO.
      </p>

      {unmatchedPo.length > 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-black">
          <p className="font-medium">
            {unmatchedPo.length} item PO diterima belum cocok katalog
          </p>
          <ul className="mt-2 list-inside list-disc text-slate-700">
            {unmatchedPo.slice(0, 8).map((u, i) => (
              <li key={`${u.po_nomor}-${u.uraian}-${i}`}>
                {u.po_nomor}: {u.uraian}
                {u.ukuran ? ` · ${u.ukuran}` : ""} ({formatQty(u.qty)})
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-600">
            Samakan nama (+ ukuran) di master, atau ubah uraian item PO lalu
            set status diterima ulang.
          </p>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <RingkasCard label="Jenis bahan" value={String(ringkas.jenis)} />
        <RingkasCard
          label="Stok menipis"
          value={String(ringkas.menipis)}
          warn={ringkas.menipis > 0}
        />
        <RingkasCard
          label="Habis"
          value={String(ringkas.habis)}
          danger={ringkas.habis > 0}
        />
        <RingkasCard
          label="Nilai stok (FIFO / harga aktual)"
          value={labelNilaiStok(ringkas.nilaiTotal)}
        />
      </div>

      <section className="space-y-3 rounded-2xl border bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-semibold text-black">Kartu stok</h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Saldo & nilai = batch masuk (harga PO aktual). Keluar potong batch
              tertua (FIFO).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              className="rounded-xl border px-3 py-2 text-sm"
              placeholder="Cari nama / ukuran…"
              value={cari}
              onChange={(e) => setCari(e.target.value)}
            />
            <select
              className="rounded-xl border px-3 py-2 text-sm"
              value={filterStatus}
              onChange={(e) =>
                setFilterStatus(e.target.value as typeof filterStatus)
              }
            >
              <option value="semua">Semua</option>
              <option value="menipis">Menipis</option>
              <option value="habis">Habis</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2 font-medium">Bahan</th>
                <th className="px-3 py-2 font-medium">Ukuran</th>
                <th className="px-3 py-2 font-medium text-right">Qty</th>
                <th className="px-3 py-2 font-medium">Satuan</th>
                <th className="px-3 py-2 font-medium text-right">Harga terakhir</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium text-right">Nilai</th>
                {canManageStok ? (
                  <th className="px-3 py-2 font-medium text-right">Aksi</th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {kartu.length === 0 ? (
                <tr>
                  <td
                    colSpan={canManageStok ? 8 : 7}
                    className="px-3 py-8 text-center text-slate-500"
                  >
                    Belum ada bahan. Tambah di form bawah.
                  </td>
                </tr>
              ) : null}
              {kartu.map((k) => (
                <tr
                  key={k.bahan.id}
                  className="border-b border-slate-100 last:border-0"
                >
                  <td className="px-3 py-2 font-medium text-black">
                    {k.bahan.nama}
                  </td>
                  <td className="px-3 py-2 text-black">
                    {k.bahan.ukuran || "—"}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-black">
                    {formatQty(k.qtyTersedia)}
                  </td>
                  <td className="px-3 py-2 text-black">{k.bahan.satuan}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-black">
                    {formatCurrency(k.hargaTerakhir)}
                  </td>
                  <td className={`px-3 py-2 font-medium ${statusClass(k.status)}`}>
                    {labelStatusStok(k.status)}
                    {k.bahan.stok_min > 0 ? (
                      <span className="ml-1 text-xs font-normal text-slate-500">
                        (min {formatQty(k.bahan.stok_min)})
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-black">
                    {formatCurrency(k.nilaiEstimasi)}
                  </td>
                  {canManageStok ? (
                    <td className="px-3 py-2 text-right">
                      <div className="flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          className="text-xs text-slate-700 hover:underline"
                          onClick={() => mulaiEdit(k.bahan)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="text-xs text-rose-700 hover:underline"
                          onClick={() =>
                            runProtected(() => void nonaktifkan(k.bahan))
                          }
                        >
                          Nonaktif
                        </button>
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {editingId && canManageStok ? (
        <form
          className="grid gap-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-5 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            runProtected(() => void simpanEdit(e));
          }}
        >
          <p className="text-sm font-semibold text-black sm:col-span-2">
            Edit master bahan
          </p>
          <label className="block text-sm font-medium text-black">
            Nama
            <input
              required
              className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
              value={editForm.nama}
              onChange={(e) =>
                setEditForm({ ...editForm, nama: e.target.value })
              }
            />
          </label>
          <label className="block text-sm font-medium text-black">
            Ukuran
            <input
              className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
              value={editForm.ukuran}
              onChange={(e) =>
                setEditForm({ ...editForm, ukuran: e.target.value })
              }
            />
          </label>
          <label className="block text-sm font-medium text-black">
            Satuan
            <input
              className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
              value={editForm.satuan}
              onChange={(e) =>
                setEditForm({ ...editForm, satuan: e.target.value })
              }
            />
          </label>
          <label className="block text-sm font-medium text-black">
            Stok minimum
            <input
              className="mt-1 w-full rounded-xl border px-3 py-2 text-sm tabular-nums"
              value={editForm.stok_min}
              onChange={(e) =>
                setEditForm({ ...editForm, stok_min: e.target.value })
              }
            />
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl border border-slate-900 bg-slate-200 px-4 py-2 text-sm text-black disabled:opacity-50"
            >
              Simpan
            </button>
            <button
              type="button"
              className="rounded-xl border px-4 py-2 text-sm"
              onClick={() => setEditingId(null)}
            >
              Batal
            </button>
          </div>
        </form>
      ) : null}

      {canManageStok ? (
        <section className="space-y-3 rounded-2xl border bg-white p-5 shadow-sm">
          <div>
            <h2 className="font-semibold text-black">Tambah bahan</h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Katalog saja (nama + ukuran harus cocok dengan item PO). Qty &
              harga masuk lewat PO diterima.
            </p>
          </div>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              runProtected(() => void simpanMasterMulti(e));
            }}
          >
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
              <p className="text-xs font-medium text-black">Tempel per kolom</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <ColPasteBox
                  label="Nama *"
                  value={colNama}
                  placeholder={"Besi hollow\nPlat\nBaut M10"}
                  onChange={setColNama}
                />
                <ColPasteBox
                  label="Ukuran"
                  value={colUkuran}
                  placeholder={"40x40x2\n2mm\n"}
                  onChange={setColUkuran}
                />
                <ColPasteBox
                  label="Satuan"
                  value={colSatuan}
                  placeholder={"batang\nlembar\npcs"}
                  onChange={setColSatuan}
                />
                <ColPasteBox
                  label="Stok min"
                  value={colStokMin}
                  placeholder={"10\n5\n20"}
                  onChange={setColStokMin}
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl border border-slate-900 bg-slate-200 px-4 py-2 text-sm text-black disabled:opacity-50"
              >
                {busy ? "Menyimpan…" : "Simpan semua bahan"}
              </button>
              <button
                type="button"
                disabled={busy}
                className="rounded-xl border px-4 py-2 text-sm disabled:opacity-50"
                onClick={() => {
                  setColNama("");
                  setColUkuran("");
                  setColSatuan("");
                  setColStokMin("");
                }}
              >
                Reset
              </button>
            </div>
          </form>
        </section>
      ) : (
        <section className="rounded-2xl border bg-white p-5 text-sm text-slate-600 shadow-sm">
          Hanya Pimpinan/Asisten yang boleh menambah master bahan.
        </section>
      )}

      <section className="space-y-3 rounded-2xl border bg-white p-5 shadow-sm">
        <div>
          <h2 className="font-semibold text-black">Ledger mutasi</h2>
          <p className="mt-0.5 text-sm text-slate-600">
            Otomatis dari PO / Aktual / stok awal (hanya baca).
          </p>
        </div>
        <div className="overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2 font-medium">Tanggal</th>
                <th className="px-3 py-2 font-medium">Jenis</th>
                <th className="px-3 py-2 font-medium">Barang</th>
                <th className="px-3 py-2 font-medium text-right">Qty</th>
                <th className="px-3 py-2 font-medium">Sumber</th>
                <th className="px-3 py-2 font-medium">Keterangan</th>
              </tr>
            </thead>
            <tbody>
              {mutasiTampil.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-3 py-8 text-center text-slate-500"
                  >
                    Belum ada mutasi.
                  </td>
                </tr>
              ) : null}
              {mutasiTampil.map((m) => (
                <tr
                  key={m.id}
                  className="border-b border-slate-100 last:border-0"
                >
                  <td className="px-3 py-2 text-black">
                    {formatDate(m.tanggal)}
                  </td>
                  <td
                    className={`px-3 py-2 font-medium ${
                      m.jenis === "masuk"
                        ? "text-emerald-700"
                        : "text-amber-700"
                    }`}
                  >
                    {labelJenisMutasi(m.jenis)}
                  </td>
                  <td className="px-3 py-2 text-black">
                    {m.bahan?.nama ?? "—"}
                    {m.bahan?.ukuran ? ` · ${m.bahan.ukuran}` : ""}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-black">
                    {labelQtyMutasi(m.jenis, m.qty)}
                    {m.bahan?.satuan ? ` ${m.bahan.satuan}` : ""}
                  </td>
                  <td className="px-3 py-2 text-black">
                    {labelSumberMutasi(m.sumber)}
                  </td>
                  <td className="px-3 py-2 text-slate-600">
                    {m.keterangan || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function RingkasCard({
  label,
  value,
  warn,
  danger,
}: {
  label: string;
  value: string;
  warn?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="rounded-2xl border bg-white px-4 py-3 shadow-sm">
      <p className="text-xs font-medium text-slate-600">{label}</p>
      <p
        className={`mt-1 text-lg font-semibold tabular-nums ${
          danger
            ? "text-rose-700"
            : warn
              ? "text-amber-700"
              : "text-black"
        }`}
      >
        {value}
      </p>
    </div>
  );
}
