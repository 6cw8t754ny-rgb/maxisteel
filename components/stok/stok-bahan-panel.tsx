"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import { useProtectedAction } from "@/hooks/use-protected-action";
import type { BahanAlias, BahanMaster, StokMutasi } from "@/lib/database.types";
import {
  parseExcelColumnPaste,
} from "@/lib/excel-paste";
import {
  formatCurrency,
  formatDate,
  formatQty,
  parseQty,
  todayLocalISO,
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
  simpanStokAwalBatch,
} from "@/lib/stok-sync";
import { loadStokWajibGudang } from "@/lib/stok-mode";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { StokWajibGudangButton } from "@/components/stok/stok-wajib-gudang-button";
import { PoBahanPanel } from "@/components/stok/po-bahan-panel";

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
  const { canManageStok, auditUpdate, user } = useEditAuth();

  const [bahan, setBahan] = useState<BahanMaster[]>(initialBahan);
  const [mutasi, setMutasi] = useState<StokMutasi[]>(initialMutasi);
  const [aliases, setAliases] = useState<
    Pick<BahanAlias, "id" | "bahan_id" | "alias">[]
  >([]);
  const [unmatchedPo, setUnmatchedPo] = useState<UnmatchedPo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cari, setCari] = useState("");
  const [stokWajibGudang, setStokWajibGudang] = useState(false);

  // —— Stok awal (tanpa PO) ——
  const [awalNama, setAwalNama] = useState("");
  const [awalUkuran, setAwalUkuran] = useState("");
  const [awalQty, setAwalQty] = useState("");
  const [awalHarga, setAwalHarga] = useState("");
  const [awalSatuan, setAwalSatuan] = useState("pcs");
  const [awalTanggal, setAwalTanggal] = useState(todayLocalISO());
  const [awalBusy, setAwalBusy] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    nama: "",
    ukuran: "",
    satuan: "pcs",
    stok_min: "0",
  });
  const [aliasDraft, setAliasDraft] = useState("");

  const load = useCallback(async () => {
    const [bRes, mRes, aRes] = await Promise.all([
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
      supabase.from("bahan_alias").select("id, bahan_id, alias"),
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
    if (aRes.error) {
      if (!/does not exist|schema cache/i.test(aRes.error.message)) {
        setError(aRes.error.message);
        return;
      }
      setAliases([]);
    } else {
      setAliases(
        (aRes.data ?? []) as Pick<BahanAlias, "id" | "bahan_id" | "alias">[],
      );
    }
    try {
      setUnmatchedPo(await listPoItemBelumTerpetakan(supabase));
    } catch {
      setUnmatchedPo([]);
    }
    setError(null);
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const s = await loadStokWajibGudang(supabase);
        if (!cancelled) setStokWajibGudang(s.aktif);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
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
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "bahan_alias" },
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
  const nilaiTotal = useMemo(
    () => ringkasStok(kartuSemua).nilaiTotal,
    [kartuSemua],
  );

  const kartu = useMemo(() => {
    const q = cari.trim().toLowerCase();
    if (!q) return kartuSemua;
    return kartuSemua.filter(
      (k) =>
        k.bahan.nama.toLowerCase().includes(q) ||
        k.bahan.ukuran.toLowerCase().includes(q) ||
        k.bahan.satuan.toLowerCase().includes(q),
    );
  }, [kartuSemua, cari]);

  const mutasiTampil = useMemo(() => {
    const map = Object.fromEntries(bahan.map((b) => [b.id, b]));
    return mutasi.slice(0, 40).map((m) => ({
      ...m,
      bahan: map[m.bahan_id] ?? null,
    }));
  }, [mutasi, bahan]);

  function mulaiEdit(row: BahanMaster) {
    setEditingId(row.id);
    setEditForm({
      nama: row.nama,
      ukuran: row.ukuran || "",
      satuan: row.satuan || "pcs",
      stok_min: formatQty(row.stok_min),
    });
    setAliasDraft("");
  }

  const aliasesEdit = useMemo(
    () =>
      editingId
        ? aliases.filter((a) => a.bahan_id === editingId)
        : [],
    [aliases, editingId],
  );

  async function tambahAlias() {
    if (!canManageStok || !editingId) return;
    const alias = aliasDraft.trim();
    if (!alias) return;
    setBusy(true);
    setError(null);
    try {
      const { error: err } = await supabase.from("bahan_alias").insert({
        bahan_id: editingId,
        alias,
        created_by: user?.id ?? null,
      });
      if (err) {
        setError(
          /duplicate|unique/i.test(err.message)
            ? `Alias "${alias}" sudah dipakai bahan lain.`
            : err.message,
        );
        return;
      }
      setAliasDraft("");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function hapusAlias(id: string) {
    if (!canManageStok) return;
    setBusy(true);
    setError(null);
    try {
      const { error: err } = await supabase
        .from("bahan_alias")
        .delete()
        .eq("id", id);
      if (err) {
        setError(err.message);
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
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

  function parseHargaKolom(raw: string): number {
    const digits = String(raw || "").replace(/[^\d]/g, "");
    if (!digits) return 0;
    return Number(digits.replace(/^0+(?=\d)/, "")) || 0;
  }

  async function simpanStokAwal(e: React.FormEvent) {
    e.preventDefault();
    if (!canManageStok) {
      setError("Hanya Pimpinan/Asisten yang boleh mengisi stok awal.");
      return;
    }
    if (stokWajibGudang) {
      setError(
        "Mode wajib gudang sudah aktif — stok masuk hanya lewat PO diterima.",
      );
      return;
    }

    const names = parseExcelColumnPaste(awalNama);
    const ukurans = parseExcelColumnPaste(awalUkuran);
    const qtys = parseExcelColumnPaste(awalQty);
    const hargas = parseExcelColumnPaste(awalHarga);
    const n = Math.max(
      names.length,
      ukurans.length,
      qtys.length,
      hargas.length,
    );

    const rows: {
      nama: string;
      ukuran: string;
      qty: number;
      harga: number;
    }[] = [];
    for (let i = 0; i < n; i++) {
      const nama = (names[i] || "").trim();
      if (!nama) continue;
      rows.push({
        nama,
        ukuran: (ukurans[i] || "").trim(),
        qty: parseQty(qtys[i] || "0"),
        harga: parseHargaKolom(hargas[i] || ""),
      });
    }

    if (rows.length === 0) {
      setError("Tempel minimal kolom Nama + Qty, lalu simpan stok awal.");
      return;
    }

    setAwalBusy(true);
    setError(null);
    setOkMsg(null);
    try {
      const result = await simpanStokAwalBatch(supabase, rows, {
        tanggal: awalTanggal || todayLocalISO(),
        satuanDefault: awalSatuan.trim() || "pcs",
        createdBy: user?.id ?? null,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setAwalNama("");
      setAwalUkuran("");
      setAwalQty("");
      setAwalHarga("");
      setOkMsg(
        `Stok awal tersimpan: ${result.mutasi} mutasi masuk` +
          (result.createdMaster > 0
            ? ` · ${result.createdMaster} bahan baru di katalog`
            : ""),
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal simpan stok awal");
    } finally {
      setAwalBusy(false);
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
      {okMsg ? (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-black">
          {okMsg}
        </p>
      ) : null}

      <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
        Bahan baru dibuat lewat <span className="font-medium text-black">PO</span>{" "}
        (atau Stok awal saat transisi). Nilai stok = FIFO harga beli aktual.
      </p>

      <StokWajibGudangButton
        onActivated={(s) => setStokWajibGudang(s.aktif)}
      />

      <PoBahanPanel />

      {canManageStok && !stokWajibGudang ? (
        <section className="space-y-3 rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
          <div>
            <h2 className="font-semibold text-black">
              Stok awal (masa transisi)
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Isi sisa fisik gudang tanpa PO. Mutasi masuk bertanda{" "}
              <span className="font-medium text-black">stok awal</span>. Nama
              boleh alias (cocok ke katalog). Jika benar-benar baru, otomatis
              dibuat.
            </p>
          </div>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              runProtected(() => void simpanStokAwal(e));
            }}
          >
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
              <p className="text-xs font-medium text-black">Tempel per kolom</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <ColPasteBox
                  label="Nama *"
                  value={awalNama}
                  placeholder={"Besi hollow\nPlat 2mm\nBaut M10"}
                  onChange={setAwalNama}
                />
                <ColPasteBox
                  label="Ukuran"
                  value={awalUkuran}
                  placeholder={"40x40x2\n2mm\n"}
                  onChange={setAwalUkuran}
                />
                <ColPasteBox
                  label="Qty *"
                  value={awalQty}
                  placeholder={"120\n45\n500"}
                  onChange={setAwalQty}
                />
                <ColPasteBox
                  label="Harga satuan *"
                  value={awalHarga}
                  placeholder={"85000\n120000\n500"}
                  onChange={setAwalHarga}
                />
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 sm:max-w-lg">
              <label className="block text-xs font-medium text-black">
                Satuan (bahan baru)
                <input
                  className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                  value={awalSatuan}
                  onChange={(e) => setAwalSatuan(e.target.value)}
                  placeholder="pcs"
                />
              </label>
              <label className="block text-xs font-medium text-black">
                Tanggal
                <input
                  type="date"
                  className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                  value={awalTanggal}
                  onChange={(e) => setAwalTanggal(e.target.value)}
                />
              </label>
            </div>
            <p className="text-[11px] text-slate-500">
              Setelah masa transisi selesai (tombol wajib gudang), pembelian
              baru hanya lewat PO.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={awalBusy}
                className="rounded-xl border border-slate-900 bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
              >
                {awalBusy ? "Menyimpan…" : "Simpan stok awal"}
              </button>
              <button
                type="button"
                disabled={awalBusy}
                className="rounded-xl border px-4 py-2 text-sm disabled:opacity-50"
                onClick={() => {
                  setAwalNama("");
                  setAwalUkuran("");
                  setAwalQty("");
                  setAwalHarga("");
                  setOkMsg(null);
                }}
              >
                Reset
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {canManageStok && stokWajibGudang ? (
        <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
          Mode wajib gudang aktif — form stok awal ditutup. Masuk stok hanya
          lewat PO diterima.
        </p>
      ) : null}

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
            Samakan nama (+ ukuran) di master, tambah alias, atau ubah uraian
            item PO lalu set status diterima ulang.
          </p>
        </div>
      ) : null}

      <div className="rounded-2xl border bg-white px-5 py-4 shadow-sm">
        <p className="text-xs font-medium text-slate-600">
          Total nilai stok di gudang
        </p>
        <p className="mt-1 text-2xl font-semibold tabular-nums text-black">
          {labelNilaiStok(nilaiTotal)}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Nilai sisa bahan (FIFO / harga aktual PO &amp; stok awal).
        </p>
      </div>

      <section className="space-y-3 rounded-2xl border bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-semibold text-black">Kartu stok</h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Saldo &amp; nilai = batch masuk (harga PO aktual). Keluar potong
              batch tertua (FIFO).
            </p>
          </div>
          <input
            className="rounded-xl border px-3 py-2 text-sm"
            placeholder="Cari nama / ukuran…"
            value={cari}
            onChange={(e) => setCari(e.target.value)}
          />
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
                    Belum ada bahan. Buat lewat PO atau Stok awal.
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
                    {aliases.some((a) => a.bahan_id === k.bahan.id) ? (
                      <span className="mt-0.5 block text-[11px] font-normal text-slate-500">
                        alias:{" "}
                        {aliases
                          .filter((a) => a.bahan_id === k.bahan.id)
                          .map((a) => a.alias)
                          .slice(0, 3)
                          .join(", ")}
                        {aliases.filter((a) => a.bahan_id === k.bahan.id)
                          .length > 3
                          ? "…"
                          : ""}
                      </span>
                    ) : null}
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

          <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 sm:col-span-2">
            <p className="text-sm font-medium text-black">
              Alias / sebutan lain
            </p>
            <p className="text-[11px] text-slate-500">
              Contoh: nama resmi &quot;Besi hollow&quot; · ukuran 40x40 — alias{" "}
              &quot;hollow 4x4&quot;, &quot;besi kotak 40&quot;. Saat ketik di
              Modal, opsi daftar akan muncul.
            </p>
            {aliasesEdit.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {aliasesEdit.map((a) => (
                  <li
                    key={a.id}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-black"
                  >
                    {a.alias}
                    <button
                      type="button"
                      className="text-rose-700 hover:underline"
                      onClick={() =>
                        runProtected(() => void hapusAlias(a.id))
                      }
                    >
                      hapus
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">Belum ada alias.</p>
            )}
            <div className="flex flex-wrap gap-2">
              <input
                className="min-w-[12rem] flex-1 rounded-lg border px-2 py-1.5 text-sm"
                placeholder="Tambah alias…"
                value={aliasDraft}
                onChange={(e) => setAliasDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    runProtected(() => void tambahAlias());
                  }
                }}
              />
              <button
                type="button"
                disabled={busy || !aliasDraft.trim()}
                className="rounded-lg border px-3 py-1.5 text-xs disabled:opacity-50"
                onClick={() => runProtected(() => void tambahAlias())}
              >
                Tambah alias
              </button>
            </div>
          </div>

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
              onClick={() => {
                setEditingId(null);
                setAliasDraft("");
              }}
            >
              Batal
            </button>
          </div>
        </form>
      ) : null}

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
