"use client";

import { useEffect, useMemo, useState } from "react";

import { MoneyInput } from "@/components/ui/money-input";
import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import { BahanNamaCombobox } from "@/components/stok/bahan-nama-combobox";
import { useProtectedAction } from "@/hooks/use-protected-action";
import type {
  BiayaBahanPekerjaan,
  OngkosTukangPekerjaan,
  StatusBiayaBahan,
} from "@/lib/database.types";
import { formatCurrency, formatQty, parseQty, todayLocalISO } from "@/lib/format";
import { hitungModalItem } from "@/lib/modal";
import {
  resolveHargaAktualBatch,
  resolveHargaAktualDariStok,
  syncAktualStokKeluar,
} from "@/lib/stok-sync";
import { loadStokWajibGudang } from "@/lib/stok-mode";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = {
  pekerjaanId: string;
  pekerjaanNama?: string;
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

/** Harga/jumlah dari Excel ID → digit mentah */
function parseHargaExcel(raw: string): string {
  const digits = String(raw || "").replace(/[^\d]/g, "");
  return digits.replace(/^0+(?=\d)/, "");
}

/**
 * Parse satu kolom Excel (satu nilai per baris).
 * Kalau baris berisi tab, ambil sel pertama saja.
 */
function parseExcelColumnPaste(text: string): string[] {
  const lines = String(text || "")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const values = lines.map((line) => {
    const cell = line.includes("\t")
      ? (line.split("\t")[0] ?? "")
      : line.includes(";")
        ? (line.split(";")[0] ?? "")
        : line;
    return cell.trim().replace(/^"|"$/g, "");
  });

  if (
    values.length > 1 &&
    /^(nama|barang|item|qty|jumlah|satuan|harga|unit|uraian|keterangan)$/i.test(
      values[0],
    )
  ) {
    return values.slice(1);
  }
  return values;
}

function statusOfOngkos(row: OngkosTukangPekerjaan): StatusBiayaBahan {
  return row.status === "dibeli" ? "dibeli" : "rencana";
}

type ColPasteBoxProps = {
  label: string;
  value: string;
  placeholder: string;
  onChange?: (v: string) => void;
  readOnly?: boolean;
  hint?: string;
};

function ColPasteBox({
  label,
  value,
  placeholder,
  onChange,
  readOnly,
  hint,
}: ColPasteBoxProps) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-2">
      <p className="text-[11px] font-medium text-black">{label}</p>
      <textarea
        className={`mt-1 w-full rounded border border-slate-200 px-1.5 py-1 font-mono text-[11px] leading-4 text-black ${
          readOnly ? "bg-slate-50 text-slate-700" : ""
        }`}
        rows={6}
        placeholder={placeholder}
        value={value}
        readOnly={readOnly}
        onChange={(e) => onChange?.(e.target.value)}
      />
      {hint ? (
        <p className="mt-1 text-[10px] leading-snug text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}

export function ModalPekerjaanPanel({
  pekerjaanId,
  pekerjaanNama,
  bahan,
  ongkos,
  onChange,
  onError,
}: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const runProtected = useProtectedAction();
  const { auditInsert, auditUpdate, canEdit, canDelete, user } = useEditAuth();
  const [open, setOpen] = useState(false);

  // —— Edit item yang sudah tersimpan ——
  const [editingBahanId, setEditingBahanId] = useState<string | null>(null);
  const [editBahan, setEditBahan] = useState({
    nama_barang: "",
    qty: "1",
    satuan: "pcs",
    harga_rencana: "",
    harga_beli: "",
    status: "rencana" as StatusBiayaBahan,
    tanggal_beli: "",
    keterangan: "",
    dari_gudang: false,
  });
  const [editHargaStokHint, setEditHargaStokHint] = useState<string | null>(null);
  const [editingTukangId, setEditingTukangId] = useState<string | null>(null);
  const [editTukang, setEditTukang] = useState({
    uraian: "",
    jumlah: "",
    status: "rencana" as StatusBiayaBahan,
    keterangan: "",
  });

  // —— Tambah bahan (per kolom) ——
  const [bahanStatus, setBahanStatus] = useState<StatusBiayaBahan>("rencana");
  const [bahanTanggalBeli, setBahanTanggalBeli] = useState(todayLocalISO());
  /** Default mati = isi harga manual (transisi). Nyala = potong stok FIFO. */
  const [bahanDariGudang, setBahanDariGudang] = useState(false);
  /** Setelah tombol sekali-pakai di /stok: wajib dari gudang. */
  const [stokWajibGudang, setStokWajibGudang] = useState(false);
  const [bahanBusy, setBahanBusy] = useState(false);
  const [colBahanNama, setColBahanNama] = useState("");
  const [colBahanQty, setColBahanQty] = useState("");
  const [colBahanSatuan, setColBahanSatuan] = useState("");
  const [colBahanHarga, setColBahanHarga] = useState("");
  const [colHargaStokHint, setColHargaStokHint] = useState<string | null>(null);

  // —— Tambah ongkos (per kolom) ——
  const [ongkosStatus, setOngkosStatus] = useState<StatusBiayaBahan>("rencana");
  const [ongkosBusy, setOngkosBusy] = useState(false);
  const [colOngkosUraian, setColOngkosUraian] = useState("");
  const [colOngkosJumlah, setColOngkosJumlah] = useState("");

  const ringkasan = useMemo(() => hitungModalItem(bahan, ongkos), [bahan, ongkos]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const s = await loadStokWajibGudang(supabase);
        if (cancelled) return;
        setStokWajibGudang(s.aktif);
        if (s.aktif) setBahanDariGudang(true);
      } catch {
        /* tabel belum ada / error jaringan — biarkan mode transisi */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase]);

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
    bahanRab.reduce(
      (acc, row) => acc + Number(row.qty) * Number(row.harga_rencana),
      0,
    ) + ongkosRab.reduce((acc, row) => acc + Number(row.jumlah), 0);
  const totalAktual =
    bahanAktual.reduce(
      (acc, row) => acc + Number(row.qty) * Number(row.harga_beli),
      0,
    ) + ongkosAktual.reduce((acc, row) => acc + Number(row.jumlah), 0);

  function startEditBahan(row: BiayaBahanPekerjaan) {
    setEditingTukangId(null);
    setEditingBahanId(row.id);
    const dariGudang = stokWajibGudang || Boolean(row.dari_gudang);
    setEditBahan({
      nama_barang: row.nama_barang,
      qty: formatQty(row.qty ?? 0),
      satuan: row.satuan || "pcs",
      harga_rencana: String(row.harga_rencana ?? 0),
      harga_beli: String(row.harga_beli ?? 0),
      status: row.status,
      tanggal_beli: row.tanggal_beli ?? "",
      keterangan: row.keterangan ?? "",
      dari_gudang: dariGudang,
    });
    setEditHargaStokHint(
      row.status === "dibeli" && dariGudang
        ? "Harga dari stock inventory (FIFO) — terkunci"
        : null,
    );
    setOpen(true);
  }

  function startEditTukang(row: OngkosTukangPekerjaan) {
    setEditingBahanId(null);
    setEditingTukangId(row.id);
    setEditTukang({
      uraian: row.uraian,
      jumlah: String(row.jumlah ?? 0),
      status: statusOfOngkos(row),
      keterangan: row.keterangan ?? "",
    });
    setOpen(true);
  }

  // Preview harga FIFO saat edit Aktual + dari gudang
  useEffect(() => {
    const dariGudang = stokWajibGudang || editBahan.dari_gudang;
    if (!editingBahanId || editBahan.status !== "dibeli" || !dariGudang) {
      if (!dariGudang) setEditHargaStokHint(null);
      return;
    }
    const nama = editBahan.nama_barang.trim();
    const qty = parseQty(editBahan.qty);
    if (!nama || qty <= 0) {
      setEditHargaStokHint("Isi nama + qty → harga dari stok");
      return;
    }
    let cancelled = false;
    const t = window.setTimeout(() => {
      void (async () => {
        const r = await resolveHargaAktualDariStok(
          supabase,
          nama,
          qty,
          editingBahanId,
        );
        if (cancelled) return;
        if (!r.ok) {
          setEditHargaStokHint(r.error);
          setEditBahan((prev) =>
            (stokWajibGudang || prev.dari_gudang) && prev.status === "dibeli"
              ? { ...prev, harga_beli: "" }
              : prev,
          );
          return;
        }
        setEditBahan((prev) =>
          (stokWajibGudang || prev.dari_gudang) && prev.status === "dibeli"
            ? {
                ...prev,
                harga_beli: String(r.hargaSatuan),
                satuan: prev.satuan.trim()
                  ? prev.satuan
                  : r.bahan.satuan || "pcs",
              }
            : prev,
        );
        setEditHargaStokHint(
          `Dari stok · tersedia ${formatQty(r.tersedia)} · FIFO terkunci`,
        );
      })();
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [
    editingBahanId,
    editBahan.status,
    editBahan.dari_gudang,
    editBahan.nama_barang,
    editBahan.qty,
    stokWajibGudang,
    supabase,
  ]);

  // Preview harga FIFO di kolom paste saat Aktual + dari gudang
  useEffect(() => {
    const dariGudang = stokWajibGudang || bahanDariGudang;
    if (bahanStatus !== "dibeli" || !dariGudang) {
      setColHargaStokHint(null);
      return;
    }
    const names = parseExcelColumnPaste(colBahanNama);
    const qtys = parseExcelColumnPaste(colBahanQty);
    const n = Math.max(names.length, qtys.length);
    const siap: { nama_barang: string; qty: number }[] = [];
    for (let i = 0; i < n; i++) {
      const nama = (names[i] || "").trim();
      if (!nama) continue;
      siap.push({ nama_barang: nama, qty: parseQty(qtys[i] || "1") });
    }
    if (siap.length === 0) {
      setColBahanHarga("");
      setColHargaStokHint("Tempel nama + qty → harga FIFO otomatis");
      return;
    }
    let cancelled = false;
    const t = window.setTimeout(() => {
      void (async () => {
        const r = await resolveHargaAktualBatch(supabase, siap);
        if (cancelled) return;
        if (!r.ok) {
          setColBahanHarga("");
          setColHargaStokHint(r.error);
          return;
        }
        setColBahanHarga(r.items.map((it) => String(it.hargaSatuan)).join("\n"));
        const satuans = parseExcelColumnPaste(colBahanSatuan);
        if (satuans.length === 0) {
          setColBahanSatuan(r.items.map((it) => it.satuanMaster).join("\n"));
        }
        setColHargaStokHint(
          "Harga dari stock inventory (FIFO) — terkunci, tidak perlu tempel",
        );
      })();
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [bahanStatus, bahanDariGudang, stokWajibGudang, colBahanNama, colBahanQty, supabase]);

  async function saveEditBahan(e: React.FormEvent) {
    e.preventDefault();
    if (!editingBahanId) return;
    const current = bahan.find((b) => b.id === editingBahanId);
    if (current && !canEdit(current)) {
      onError?.("Tidak bisa diubah (bukan milik Anda hari ini / tidak berwenang).");
      return;
    }
    const nama = editBahan.nama_barang.trim();
    if (!nama) return;

    const satuanRaw = editBahan.satuan.trim() || "pcs";
    const satuan = /^\d+[.,]?\d*$/.test(satuanRaw) ? "pcs" : satuanRaw;
    const qty = parseQty(editBahan.qty);
    const dariGudang =
      editBahan.status === "dibeli" &&
      (stokWajibGudang || Boolean(editBahan.dari_gudang));

    runProtected(async () => {
      let hargaBeli =
        editBahan.status === "dibeli" ? Number(editBahan.harga_beli) || 0 : 0;
      let hargaRencana = Number(editBahan.harga_rencana) || 0;

      if (editBahan.status === "dibeli" && dariGudang) {
        const harga = await resolveHargaAktualDariStok(
          supabase,
          nama,
          qty,
          editingBahanId,
        );
        if (!harga.ok) {
          onError?.(harga.error);
          return;
        }
        hargaBeli = harga.hargaSatuan;
      }
      if (editBahan.status === "dibeli" && hargaRencana <= 0 && hargaBeli > 0) {
        hargaRencana = hargaBeli;
      }

      const { error: err } = await supabase
        .from("biaya_bahan_pekerjaan")
        .update({
          nama_barang: nama,
          qty,
          satuan,
          harga_rencana: hargaRencana,
          harga_beli: hargaBeli,
          status: editBahan.status,
          tanggal_beli:
            editBahan.status === "dibeli" && editBahan.tanggal_beli
              ? editBahan.tanggal_beli
              : null,
          keterangan: editBahan.keterangan.trim(),
          dari_gudang: dariGudang,
          ...auditUpdate(),
        })
        .eq("id", editingBahanId);
      if (err) {
        onError?.(err.message);
        return;
      }

      const sync = await syncAktualStokKeluar(
        supabase,
        {
          id: editingBahanId,
          nama_barang: nama,
          qty,
          status: editBahan.status,
          dari_gudang: dariGudang,
          tanggal_beli:
            editBahan.status === "dibeli" && editBahan.tanggal_beli
              ? editBahan.tanggal_beli
              : null,
          keterangan: editBahan.keterangan.trim(),
          harga_beli: hargaBeli,
        },
        {
          createdBy: user?.id ?? null,
          labelProyek: pekerjaanNama || undefined,
        },
      );
      if (!sync.ok) {
        onError?.(sync.error);
        onChange();
        return;
      }

      onError?.(null);
      setEditingBahanId(null);
      onChange();
    });
  }

  async function saveEditTukang(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTukangId) return;
    const current = ongkos.find((o) => o.id === editingTukangId);
    if (current && !canEdit(current)) {
      onError?.("Tidak bisa diubah (bukan milik Anda hari ini / tidak berwenang).");
      return;
    }
    const uraian = editTukang.uraian.trim();
    if (!uraian) return;

    runProtected(async () => {
      const { error: err } = await supabase
        .from("ongkos_tukang_pekerjaan")
        .update({
          uraian,
          jumlah: Number(editTukang.jumlah) || 0,
          status: editTukang.status,
          keterangan: editTukang.keterangan.trim(),
          ...auditUpdate(),
        })
        .eq("id", editingTukangId);
      if (err) {
        onError?.(err.message);
        return;
      }
      onError?.(null);
      setEditingTukangId(null);
      onChange();
    });
  }

  async function saveBahanMulti(e: React.FormEvent) {
    e.preventDefault();
    const names = parseExcelColumnPaste(colBahanNama);
    const qtys = parseExcelColumnPaste(colBahanQty);
    const satuans = parseExcelColumnPaste(colBahanSatuan);
    const hargas = parseExcelColumnPaste(colBahanHarga);
    const n = Math.max(names.length, qtys.length, satuans.length, hargas.length);

    const siap: {
      nama_barang: string;
      qty: number;
      satuan: string;
      harga: number;
    }[] = [];
    for (let i = 0; i < n; i++) {
      const nama = (names[i] || "").trim();
      if (!nama) continue;
      const satuanRaw = (satuans[i] || "pcs").trim() || "pcs";
      const satuan = /^\d+[.,]?\d*$/.test(satuanRaw) ? "pcs" : satuanRaw;
      siap.push({
        nama_barang: nama,
        qty: parseQty(qtys[i] || "1"),
        satuan,
        harga: Number(parseHargaExcel(hargas[i] || "")) || 0,
      });
    }

    if (siap.length === 0) {
      onError?.("Tempel minimal kolom Nama barang, lalu simpan.");
      return;
    }

    setBahanBusy(true);
    onError?.(null);
    try {
      const tanggal =
        bahanStatus === "dibeli" ? bahanTanggalBeli || todayLocalISO() : null;
      const dariGudang =
        bahanStatus === "dibeli" && (stokWajibGudang || bahanDariGudang);

      let hargaByIndex: number[] | null = null;
      if (dariGudang) {
        const resolved = await resolveHargaAktualBatch(
          supabase,
          siap.map((r) => ({ nama_barang: r.nama_barang, qty: r.qty })),
        );
        if (!resolved.ok) {
          onError?.(resolved.error);
          return;
        }
        hargaByIndex = resolved.items.map((it) => it.hargaSatuan);
        for (let i = 0; i < siap.length; i++) {
          const masterSat = resolved.items[i]?.satuanMaster;
          if (masterSat && (!(satuans[i] || "").trim())) {
            siap[i]!.satuan = masterSat;
          }
        }
      }

      const payload = siap.map((row, i) => {
        const harga =
          dariGudang && hargaByIndex
            ? hargaByIndex[i] ?? 0
            : row.harga;
        const hargaRencana =
          bahanStatus === "rencana" ? row.harga : harga > 0 ? harga : 0;
        const hargaBeli = bahanStatus === "dibeli" ? harga : 0;
        return {
          pekerjaan_id: pekerjaanId,
          nama_barang: row.nama_barang,
          qty: row.qty,
          satuan: row.satuan,
          harga_rencana: hargaRencana,
          harga_beli: hargaBeli,
          status: bahanStatus,
          tanggal_beli: tanggal,
          keterangan: "",
          dari_gudang: dariGudang,
          ...auditInsert(),
        };
      });
      const { data, error: err } = await supabase
        .from("biaya_bahan_pekerjaan")
        .insert(payload)
        .select("*");
      if (err) {
        onError?.(err.message);
        return;
      }

      if (dariGudang) {
        const inserted = (data ?? []) as BiayaBahanPekerjaan[];
        const gagal: string[] = [];
        for (const row of inserted) {
          const sync = await syncAktualStokKeluar(
            supabase,
            {
              id: row.id,
              nama_barang: row.nama_barang,
              qty: Number(row.qty) || 0,
              status: row.status,
              dari_gudang: true,
              tanggal_beli: row.tanggal_beli,
              keterangan: row.keterangan || "",
              harga_beli: Number(row.harga_beli) || 0,
            },
            {
              createdBy: user?.id ?? null,
              labelProyek: pekerjaanNama || undefined,
            },
          );
          if (!sync.ok) {
            await supabase.from("biaya_bahan_pekerjaan").delete().eq("id", row.id);
            gagal.push(`${row.nama_barang}: ${sync.error}`);
          }
        }
        if (gagal.length > 0) {
          onError?.(
            `Gagal potong stok (baris dibatalkan):\n${gagal.slice(0, 5).join("\n")}`,
          );
        }
      }

      setColBahanNama("");
      setColBahanQty("");
      setColBahanSatuan("");
      setColBahanHarga("");
      setColHargaStokHint(null);
      onChange();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Gagal menyimpan bahan");
    } finally {
      setBahanBusy(false);
    }
  }

  async function saveOngkosMulti(e: React.FormEvent) {
    e.preventDefault();
    const uraians = parseExcelColumnPaste(colOngkosUraian);
    const jumlahs = parseExcelColumnPaste(colOngkosJumlah);
    const n = Math.max(uraians.length, jumlahs.length);

    const siap: { uraian: string; jumlah: number }[] = [];
    for (let i = 0; i < n; i++) {
      const uraian = (uraians[i] || "").trim();
      if (!uraian) continue;
      siap.push({
        uraian,
        jumlah: Number(parseHargaExcel(jumlahs[i] || "")) || 0,
      });
    }

    if (siap.length === 0) {
      onError?.("Tempel minimal kolom Uraian, lalu simpan.");
      return;
    }

    setOngkosBusy(true);
    onError?.(null);
    try {
      const payload = siap.map((row) => ({
        pekerjaan_id: pekerjaanId,
        uraian: row.uraian,
        jumlah: row.jumlah,
        status: ongkosStatus,
        keterangan: "",
        ...auditInsert(),
      }));
      const { error: err } = await supabase
        .from("ongkos_tukang_pekerjaan")
        .insert(payload);
      if (err) {
        onError?.(err.message);
        return;
      }
      setColOngkosUraian("");
      setColOngkosJumlah("");
      onChange();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Gagal menyimpan ongkos");
    } finally {
      setOngkosBusy(false);
    }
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
      if (editingBahanId === id) setEditingBahanId(null);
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
      if (editingTukangId === id) setEditingTukangId(null);
      onChange();
    });
  }

  function entriesFor(
    bahanRowsList: BiayaBahanPekerjaan[],
    ongkosRowsList: OngkosTukangPekerjaan[],
    mode: "rab" | "aktual",
  ): KolomEntry[] {
    const bahanEntries: KolomEntry[] = bahanRowsList.map((row) => ({
      id: row.id,
      kind: "bahan",
      title: row.nama_barang,
      subtitle:
        mode === "rab"
          ? `Bahan · ${formatQty(row.qty)} ${row.satuan} · ${formatCurrency(Number(row.qty) * Number(row.harga_rencana))}`
          : `Bahan · ${formatQty(row.qty)} ${row.satuan} · ${formatCurrency(Number(row.qty) * Number(row.harga_beli))}${
              row.tanggal_beli ? ` · ${row.tanggal_beli}` : ""
            }${row.dari_gudang ? " · dari gudang" : " · manual"}`,
      allowEdit: canEdit(row),
      allowRemove: canDelete,
      onEdit: () => startEditBahan(row),
      onRemove: () => removeBahan(row.id),
    }));
    const ongkosEntries: KolomEntry[] = ongkosRowsList.map((row) => ({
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
            {stokWajibGudang
              ? "Mode wajib gudang aktif: Aktual bahan harus dari stock inventory (FIFO)."
              : "Masa transisi: Aktual boleh isi harga manual (tanpa PO). Centang “Ambil dari gudang” jika stok sudah siap. Tombol sekali-pakai ada di /stok."}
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

          {editingBahanId ? (
            <form
              className="grid gap-2 rounded-lg border border-amber-200 bg-amber-50/60 p-3 sm:grid-cols-2"
              onSubmit={(e) => void saveEditBahan(e)}
            >
              <p className="text-sm font-semibold text-black sm:col-span-2">
                Edit bahan tersimpan
              </p>
              <div className="sm:col-span-2">
                <BahanNamaCombobox
                  label="Nama barang"
                  required
                  value={editBahan.nama_barang}
                  onChange={(v, selected) =>
                    setEditBahan({
                      ...editBahan,
                      nama_barang: v,
                      ...(selected
                        ? {
                            satuan: selected.satuan || editBahan.satuan,
                          }
                        : {}),
                    })
                  }
                  hint="Ketik lalu pilih dari daftar. Jika belum ada, pilih “Jadikan master baru”."
                />
              </div>
              <label className="block text-xs font-medium text-black">
                Qty
                <input
                  required
                  type="text"
                  inputMode="decimal"
                  placeholder="1 atau 1/2, 1/4"
                  className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm tabular-nums"
                  value={editBahan.qty}
                  onChange={(e) =>
                    setEditBahan({ ...editBahan, qty: e.target.value })
                  }
                />
                <span className="mt-0.5 block text-[11px] font-normal text-slate-500">
                  Boleh pecahan: 1/2, 1/4, 0.5
                </span>
              </label>
              <label className="block text-xs font-medium text-black">
                Satuan
                <input
                  className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                  value={editBahan.satuan}
                  onChange={(e) =>
                    setEditBahan({ ...editBahan, satuan: e.target.value })
                  }
                />
              </label>
              <label className="block text-xs font-medium text-black sm:col-span-2">
                Opsi
                <select
                  className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                  value={editBahan.status}
                  onChange={(e) =>
                    setEditBahan({
                      ...editBahan,
                      status: e.target.value as StatusBiayaBahan,
                    })
                  }
                >
                  <option value="rencana">RAB</option>
                  <option value="dibeli">Aktual</option>
                </select>
              </label>
              {editBahan.status === "rencana" ? (
                <div className="sm:col-span-2">
                  <MoneyInput
                    label="Harga RAB"
                    value={editBahan.harga_rencana}
                    onChange={(v) =>
                      setEditBahan({ ...editBahan, harga_rencana: v })
                    }
                  />
                </div>
              ) : (
                <>
                  <div>
                    <MoneyInput
                      label={
                        stokWajibGudang || editBahan.dari_gudang
                          ? "Harga aktual (dari stok)"
                          : "Harga aktual"
                      }
                      value={editBahan.harga_beli}
                      onChange={(v) =>
                        setEditBahan({ ...editBahan, harga_beli: v })
                      }
                      disabled={stokWajibGudang || editBahan.dari_gudang}
                    />
                    {(stokWajibGudang || editBahan.dari_gudang) &&
                    editHargaStokHint ? (
                      <p className="mt-1 text-[11px] text-slate-600">
                        {editHargaStokHint}
                      </p>
                    ) : null}
                  </div>
                  <label className="block text-xs font-medium text-black">
                    Tanggal
                    <input
                      type="date"
                      className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                      value={editBahan.tanggal_beli}
                      onChange={(e) =>
                        setEditBahan({
                          ...editBahan,
                          tanggal_beli: e.target.value,
                        })
                      }
                    />
                  </label>
                  {!stokWajibGudang ? (
                    <label className="flex items-start gap-2 text-xs font-medium text-black sm:col-span-2">
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={editBahan.dari_gudang}
                        onChange={(e) =>
                          setEditBahan({
                            ...editBahan,
                            dari_gudang: e.target.checked,
                          })
                        }
                      />
                      <span>
                        Ambil dari gudang (potong stok + harga FIFO terkunci).
                        Default mati = isi harga manual (transisi, tanpa PO).
                      </span>
                    </label>
                  ) : (
                    <p className="text-[11px] text-slate-600 sm:col-span-2">
                      Mode wajib gudang: baris Aktual selalu potong stok.
                    </p>
                  )}
                </>
              )}
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <button
                  type="submit"
                  className="rounded-lg border border-slate-900 bg-slate-200 px-3 py-1.5 text-xs text-black"
                >
                  Simpan bahan
                </button>
                <button
                  type="button"
                  onClick={() => setEditingBahanId(null)}
                  className="rounded-lg border px-3 py-1.5 text-xs"
                >
                  Batal
                </button>
              </div>
            </form>
          ) : null}

          {editingTukangId ? (
            <form
              className="grid gap-2 rounded-lg border border-amber-200 bg-amber-50/60 p-3 sm:grid-cols-2"
              onSubmit={(e) => void saveEditTukang(e)}
            >
              <p className="text-sm font-semibold text-black sm:col-span-2">
                Edit ongkos tersimpan
              </p>
              <label className="block text-xs font-medium text-black sm:col-span-2">
                Uraian
                <input
                  required
                  className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                  value={editTukang.uraian}
                  onChange={(e) =>
                    setEditTukang({ ...editTukang, uraian: e.target.value })
                  }
                />
              </label>
              <label className="block text-xs font-medium text-black">
                Opsi
                <select
                  className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                  value={editTukang.status}
                  onChange={(e) =>
                    setEditTukang({
                      ...editTukang,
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
                value={editTukang.jumlah}
                onChange={(v) => setEditTukang({ ...editTukang, jumlah: v })}
              />
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <button
                  type="submit"
                  className="rounded-lg border border-slate-900 bg-slate-200 px-3 py-1.5 text-xs text-black"
                >
                  Simpan ongkos
                </button>
                <button
                  type="button"
                  onClick={() => setEditingTukangId(null)}
                  className="rounded-lg border px-3 py-1.5 text-xs"
                >
                  Batal
                </button>
              </div>
            </form>
          ) : null}

          {/* —— Tambah bahan per kolom —— */}
          <div className="space-y-3 border-t border-slate-200 pt-4">
            <div>
              <h4 className="text-sm font-semibold text-black">Tambah bahan</h4>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {stokWajibGudang
                  ? "Aktual: nama harus cocok katalog /stok; harga FIFO otomatis terkunci."
                  : "Default Aktual = harga manual (transisi). Centang “Ambil dari gudang” jika stok siap. Tombol wajib gudang sekali-pakai di halaman /stok."}
              </p>
            </div>
            <form className="space-y-3" onSubmit={(e) => void saveBahanMulti(e)}>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="block text-xs font-medium text-black">
                  Opsi untuk semua baris
                  <select
                    className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                    value={bahanStatus}
                    onChange={(e) => {
                      const next = e.target.value as StatusBiayaBahan;
                      setBahanStatus(next);
                      if (next !== "dibeli") {
                        if (!stokWajibGudang) setBahanDariGudang(false);
                        setColHargaStokHint(null);
                      } else if (stokWajibGudang) {
                        setBahanDariGudang(true);
                      }
                    }}
                  >
                    <option value="rencana">RAB</option>
                    <option value="dibeli">Aktual</option>
                  </select>
                </label>
                {bahanStatus === "dibeli" ? (
                  <label className="block text-xs font-medium text-black">
                    Tanggal
                    <input
                      type="date"
                      className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                      value={bahanTanggalBeli}
                      onChange={(e) => setBahanTanggalBeli(e.target.value)}
                    />
                  </label>
                ) : null}
              </div>
              {bahanStatus === "dibeli" && !stokWajibGudang ? (
                <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs font-medium text-black">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={bahanDariGudang}
                    onChange={(e) => {
                      setBahanDariGudang(e.target.checked);
                      if (!e.target.checked) {
                        setColHargaStokHint(null);
                      } else {
                        setColBahanHarga("");
                      }
                    }}
                  />
                  <span>
                    Ambil dari gudang — potong stok + harga FIFO terkunci. Nama
                    harus cocok katalog /stok.{" "}
                    <span className="font-normal text-slate-600">
                      Matikan (default) = tempel nama, qty, satuan, harga
                      manual tanpa PO (masa transisi).
                    </span>
                  </span>
                </label>
              ) : null}
              {bahanStatus === "dibeli" && stokWajibGudang ? (
                <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] text-slate-700">
                  Mode wajib gudang aktif. Nama harus cocok katalog /stok.
                  Harga dari FIFO — terkunci.
                </p>
              ) : null}

              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                <p className="text-xs font-medium text-black">Tempel per kolom</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <ColPasteBox
                    label="Nama barang"
                    value={colBahanNama}
                    placeholder={"Besi hollow\nhollow 4x4\nBaut M10"}
                    onChange={setColBahanNama}
                    hint="Boleh alias — akan cocok ke nama resmi katalog."
                  />
                  <ColPasteBox
                    label="Qty (boleh 1/2, 1/4)"
                    value={colBahanQty}
                    placeholder={"1\n1/2\n1/4\n0.5"}
                    onChange={setColBahanQty}
                  />
                  <ColPasteBox
                    label="Satuan"
                    value={colBahanSatuan}
                    placeholder={"batang\nlembar\npcs"}
                    onChange={setColBahanSatuan}
                  />
                  {bahanStatus === "dibeli" &&
                  (stokWajibGudang || bahanDariGudang) ? (
                    <ColPasteBox
                      label="Harga aktual (stok)"
                      value={colBahanHarga}
                      placeholder={"otomatis…"}
                      readOnly
                      hint={
                        colHargaStokHint ||
                        "Otomatis dari FIFO stok — terkunci"
                      }
                    />
                  ) : (
                    <ColPasteBox
                      label={
                        bahanStatus === "dibeli" ? "Harga aktual" : "Harga RAB"
                      }
                      value={colBahanHarga}
                      placeholder={"85000\n120000\n500"}
                      onChange={setColBahanHarga}
                    />
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={bahanBusy}
                  className="rounded-lg border border-slate-900 bg-slate-200 px-3 py-1.5 text-xs text-black disabled:opacity-50"
                >
                  {bahanBusy
                    ? "Menyimpan…"
                    : bahanStatus === "dibeli"
                      ? "Simpan semua ke Aktual"
                      : "Simpan semua ke RAB"}
                </button>
                <button
                  type="button"
                  disabled={bahanBusy}
                  onClick={() => {
                    setColBahanNama("");
                    setColBahanQty("");
                    setColBahanSatuan("");
                    setColBahanHarga("");
                    setColHargaStokHint(null);
                  }}
                  className="rounded-lg border px-3 py-1.5 text-xs disabled:opacity-50"
                >
                  Reset
                </button>
              </div>
            </form>
          </div>

          {/* —— Tambah ongkos per kolom —— */}
          <div className="space-y-3 border-t border-slate-200 pt-4">
            <div>
              <h4 className="text-sm font-semibold text-black">
                Tambah ongkos tukang
              </h4>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Tempel per kolom dari Excel (Uraian, Jumlah) → Simpan semua.
              </p>
            </div>
            <form className="space-y-3" onSubmit={(e) => void saveOngkosMulti(e)}>
              <label className="block text-xs font-medium text-black sm:max-w-xs">
                Opsi untuk semua baris
                <select
                  className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                  value={ongkosStatus}
                  onChange={(e) =>
                    setOngkosStatus(e.target.value as StatusBiayaBahan)
                  }
                >
                  <option value="rencana">RAB</option>
                  <option value="dibeli">Aktual</option>
                </select>
              </label>

              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                <p className="text-xs font-medium text-black">Tempel per kolom</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <ColPasteBox
                    label="Uraian"
                    value={colOngkosUraian}
                    placeholder={"Las\nFinishing\nAssembly"}
                    onChange={setColOngkosUraian}
                  />
                  <ColPasteBox
                    label="Jumlah (Rp)"
                    value={colOngkosJumlah}
                    placeholder={"500000\n750000\n300000"}
                    onChange={setColOngkosJumlah}
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={ongkosBusy}
                  className="rounded-lg border border-slate-900 bg-slate-200 px-3 py-1.5 text-xs text-black disabled:opacity-50"
                >
                  {ongkosBusy
                    ? "Menyimpan…"
                    : ongkosStatus === "dibeli"
                      ? "Simpan semua ke Aktual"
                      : "Simpan semua ke RAB"}
                </button>
                <button
                  type="button"
                  disabled={ongkosBusy}
                  onClick={() => {
                    setColOngkosUraian("");
                    setColOngkosJumlah("");
                  }}
                  className="rounded-lg border px-3 py-1.5 text-xs disabled:opacity-50"
                >
                  Reset
                </button>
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
      <p className="text-xs font-semibold uppercase tracking-wide text-black">
        {title}
      </p>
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
