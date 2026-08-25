import type { SupabaseClient } from "@supabase/supabase-js";

import type {
  BahanMaster,
  BiayaBahanPekerjaan,
  Database,
  PoBahan,
  PoBahanItem,
  StokMutasi,
} from "@/lib/database.types";
import {
  resolveBahanDenganAlias,
  type BahanAliasRow,
} from "@/lib/bahan-saran";
import { keyBahanNamaUkuran } from "@/lib/excel-paste";
import { todayLocalISO } from "@/lib/format";
import {
  hitungBiayaFifoKeluar,
  hitungHargaBeliTerakhir,
} from "@/lib/stok";

type Client = SupabaseClient<Database>;

export type ResolveBahanResult =
  | { ok: true; bahan: BahanMaster }
  | { ok: false; error: string };

export function resolveBahanMaster(
  master: BahanMaster[],
  nama: string,
  ukuran = "",
  aliases: BahanAliasRow[] = [],
): ResolveBahanResult {
  return resolveBahanDenganAlias(master, aliases, nama, ukuran);
}

async function loadMaster(client: Client): Promise<BahanMaster[]> {
  const { data, error } = await client
    .from("bahan_master")
    .select("*")
    .eq("aktif", true);
  if (error) throw new Error(error.message);
  return (data ?? []) as BahanMaster[];
}

async function loadAliases(client: Client): Promise<BahanAliasRow[]> {
  const { data, error } = await client
    .from("bahan_alias")
    .select("id, bahan_id, alias");
  if (error) {
    // Tabel belum ada → lanjut tanpa alias
    if (/does not exist|schema cache/i.test(error.message)) return [];
    throw new Error(error.message);
  }
  return (data ?? []) as BahanAliasRow[];
}

export async function loadBahanSaranData(client: Client): Promise<{
  master: BahanMaster[];
  aliases: BahanAliasRow[];
}> {
  const [master, aliases] = await Promise.all([
    loadMaster(client),
    loadAliases(client),
  ]);
  return { master, aliases };
}

type MutasiStokRow = Pick<
  StokMutasi,
  | "id"
  | "bahan_id"
  | "jenis"
  | "qty"
  | "harga_satuan"
  | "tanggal"
  | "created_at"
  | "biaya_bahan_id"
>;

async function loadAllMutasi(client: Client): Promise<MutasiStokRow[]> {
  const { data, error } = await client
    .from("stok_mutasi")
    .select(
      "id, bahan_id, jenis, qty, harga_satuan, tanggal, created_at, biaya_bahan_id",
    );
  if (error) throw new Error(error.message);
  return (data ?? []) as MutasiStokRow[];
}

export type SyncPoResult = {
  matched: number;
  unmatched: { uraian: string; ukuran: string; reason: string }[];
};

/** Sinkron mutasi masuk dari PO. Status ≠ diterima → hapus mutasi PO ini. */
export async function syncPoStokMasuk(
  client: Client,
  poId: string,
  opts?: { createdBy?: string | null },
): Promise<SyncPoResult> {
  const { data: po, error: poErr } = await client
    .from("po_bahan")
    .select("*")
    .eq("id", poId)
    .maybeSingle();
  if (poErr) throw new Error(poErr.message);
  if (!po) throw new Error("PO tidak ditemukan");

  const poRow = po as PoBahan;

  if (poRow.status !== "diterima") {
    const { data: before } = await client
      .from("stok_mutasi")
      .select("bahan_id")
      .eq("po_bahan_id", poId);
    await client.from("stok_mutasi").delete().eq("po_bahan_id", poId);
    const ids = [
      ...new Set((before ?? []).map((r) => r.bahan_id).filter(Boolean)),
    ] as string[];
    for (const bahanId of ids) {
      await refreshHargaAcuanBahan(client, bahanId);
    }
    return { matched: 0, unmatched: [] };
  }

  const { data: items, error: itemErr } = await client
    .from("po_bahan_item")
    .select("*")
    .eq("po_bahan_id", poId);
  if (itemErr) throw new Error(itemErr.message);
  const itemRows = (items ?? []) as PoBahanItem[];

  const master = await loadMaster(client);
  const aliases = await loadAliases(client);
  const unmatched: SyncPoResult["unmatched"] = [];
  const keepItemIds: string[] = [];
  const affectedBahan = new Set<string>();
  const createdBy = opts?.createdBy ? { created_by: opts.createdBy } : {};

  for (const item of itemRows) {
    const qty = Number(item.qty) || 0;
    if (qty <= 0) continue;
    const resolved = resolveBahanMaster(
      master,
      item.uraian,
      item.ukuran || "",
      aliases,
    );
    if (!resolved.ok) {
      unmatched.push({
        uraian: item.uraian,
        ukuran: item.ukuran || "",
        reason: resolved.error,
      });
      continue;
    }

    const harga = Number(item.harga_satuan) || 0;
    const ket = [
      poRow.nomor,
      poRow.supplier ? `Supplier ${poRow.supplier}` : "",
      harga > 0 ? `@ ${harga}` : "",
    ]
      .filter(Boolean)
      .join(" · ");

    const { data: existing } = await client
      .from("stok_mutasi")
      .select("id")
      .eq("po_bahan_item_id", item.id)
      .maybeSingle();

    if (existing?.id) {
      const { error: upErr } = await client
        .from("stok_mutasi")
        .update({
          bahan_id: resolved.bahan.id,
          jenis: "masuk",
          qty,
          tanggal: poRow.tanggal || todayLocalISO(),
          keterangan: ket,
          sumber: "po",
          harga_satuan: harga,
          po_bahan_id: poId,
        })
        .eq("id", existing.id);
      if (upErr) throw new Error(upErr.message);
    } else {
      const { error: inErr } = await client.from("stok_mutasi").insert({
        bahan_id: resolved.bahan.id,
        jenis: "masuk",
        qty,
        tanggal: poRow.tanggal || todayLocalISO(),
        keterangan: ket,
        sumber: "po",
        harga_satuan: harga,
        po_bahan_id: poId,
        po_bahan_item_id: item.id,
        ...createdBy,
      });
      if (inErr) throw new Error(inErr.message);
    }

    keepItemIds.push(item.id);
    affectedBahan.add(resolved.bahan.id);
  }

  // Hapus mutasi PO yang item-nya sudah tidak cocok / dihapus
  const { data: existingPoMutasi } = await client
    .from("stok_mutasi")
    .select("id, po_bahan_item_id, bahan_id")
    .eq("po_bahan_id", poId);
  for (const m of existingPoMutasi ?? []) {
    if (!m.po_bahan_item_id || !keepItemIds.includes(m.po_bahan_item_id)) {
      if (m.bahan_id) affectedBahan.add(m.bahan_id);
      await client.from("stok_mutasi").delete().eq("id", m.id);
    }
  }

  for (const bahanId of affectedBahan) {
    await refreshHargaAcuanBahan(client, bahanId);
  }

  return { matched: keepItemIds.length, unmatched };
}

async function refreshHargaAcuanBahan(client: Client, bahanId: string) {
  const { data, error } = await client
    .from("stok_mutasi")
    .select("jenis, qty, harga_satuan, tanggal, created_at")
    .eq("bahan_id", bahanId);
  if (error) throw new Error(error.message);
  const harga = hitungHargaBeliTerakhir(
    (data ?? []) as Pick<
      StokMutasi,
      "jenis" | "qty" | "harga_satuan" | "tanggal" | "created_at"
    >[],
  );
  const { error: upErr } = await client
    .from("bahan_master")
    .update({ harga_acuan: harga })
    .eq("id", bahanId);
  if (upErr) throw new Error(upErr.message);
}

export type StokAwalRow = {
  nama: string;
  ukuran: string;
  qty: number;
  harga: number;
  satuan?: string;
};

/**
 * Isi stok gudang tanpa PO (masa transisi).
 * Master dibuat otomatis jika belum ada; mutasi masuk sumber = awal.
 */
export async function simpanStokAwalBatch(
  client: Client,
  rows: StokAwalRow[],
  opts?: {
    tanggal?: string;
    satuanDefault?: string;
    createdBy?: string | null;
  },
): Promise<
  | { ok: true; createdMaster: number; mutasi: number }
  | { ok: false; error: string }
> {
  if (rows.length === 0) {
    return { ok: false, error: "Tidak ada baris untuk disimpan." };
  }

  const tanggal = opts?.tanggal || todayLocalISO();
  const satuanDefault = (opts?.satuanDefault || "pcs").trim() || "pcs";
  const createdBy = opts?.createdBy ? { created_by: opts.createdBy } : {};

  const { data: allMaster, error: mErr } = await client
    .from("bahan_master")
    .select("*");
  if (mErr) return { ok: false, error: mErr.message };

  const masterList = (allMaster ?? []) as BahanMaster[];
  const aliases = await loadAliases(client);
  const byKey = new Map(
    masterList.map((b) => [keyBahanNamaUkuran(b.nama, b.ukuran || ""), b]),
  );

  let createdMaster = 0;
  let mutasiCount = 0;
  const affected = new Set<string>();

  for (const row of rows) {
    const nama = row.nama.trim();
    if (!nama) continue;
    const ukuran = (row.ukuran || "").trim();
    const qty = Math.round((Number(row.qty) || 0) * 1000) / 1000;
    const harga = Math.max(0, Math.round(Number(row.harga) || 0));
    if (qty <= 0) {
      return {
        ok: false,
        error: `Qty harus > 0 untuk "${nama}"${ukuran ? ` · ${ukuran}` : ""}.`,
      };
    }

    const resolved = resolveBahanMaster(masterList, nama, ukuran, aliases);
    let bahan = resolved.ok ? resolved.bahan : null;
    const key = bahan
      ? keyBahanNamaUkuran(bahan.nama, bahan.ukuran || "")
      : keyBahanNamaUkuran(nama, ukuran);

    if (!bahan) {
      const satuan =
        (row.satuan || "").trim() ||
        (/^\d+[.,]?\d*$/.test(satuanDefault) ? "pcs" : satuanDefault);
      const { data: inserted, error: inErr } = await client
        .from("bahan_master")
        .insert({
          nama,
          ukuran,
          satuan,
          stok_min: 0,
          harga_acuan: harga,
          aktif: true,
          ...createdBy,
          ...(opts?.createdBy ? { updated_by: opts.createdBy } : {}),
        })
        .select("*")
        .single();
      if (inErr) return { ok: false, error: inErr.message };
      bahan = inserted as BahanMaster;
      byKey.set(key, bahan);
      masterList.push(bahan);
      createdMaster += 1;
    } else if (!bahan.aktif) {
      const { error: upErr } = await client
        .from("bahan_master")
        .update({
          aktif: true,
          ...(opts?.createdBy ? { updated_by: opts.createdBy } : {}),
        })
        .eq("id", bahan.id);
      if (upErr) return { ok: false, error: upErr.message };
      bahan = { ...bahan, aktif: true };
      byKey.set(key, bahan);
    }

    const ket = [
      "Stok awal",
      harga > 0 ? `@ ${harga}` : "",
    ]
      .filter(Boolean)
      .join(" · ");

    const { error: mutErr } = await client.from("stok_mutasi").insert({
      bahan_id: bahan.id,
      jenis: "masuk",
      qty,
      tanggal,
      keterangan: ket,
      sumber: "awal",
      harga_satuan: harga,
      ...createdBy,
    });
    if (mutErr) return { ok: false, error: mutErr.message };

    mutasiCount += 1;
    affected.add(bahan.id);
  }

  if (mutasiCount === 0) {
    return { ok: false, error: "Tempel minimal kolom Nama + Qty (> 0)." };
  }

  for (const bahanId of affected) {
    await refreshHargaAcuanBahan(client, bahanId);
  }

  return { ok: true, createdMaster, mutasi: mutasiCount };
}

export type SyncAktualResult =
  | { ok: true }
  | { ok: false; error: string };

export type HargaAktualStokOk = {
  ok: true;
  bahan: BahanMaster;
  hargaSatuan: number;
  total: number;
  tersedia: number;
};

export type HargaAktualStokFail = { ok: false; error: string };

/** Harga FIFO + cek stok untuk satu baris Aktual (selalu dari gudang). */
export async function resolveHargaAktualDariStok(
  client: Client,
  namaBarang: string,
  qty: number,
  excludeBiayaBahanId?: string | null,
): Promise<HargaAktualStokOk | HargaAktualStokFail> {
  const master = await loadMaster(client);
  const aliases = await loadAliases(client);
  const resolved = resolveBahanMaster(master, namaBarang, "", aliases);
  if (!resolved.ok) return { ok: false, error: resolved.error };

  const allMutasi = await loadAllMutasi(client);
  const others = excludeBiayaBahanId
    ? allMutasi.filter((m) => m.biaya_bahan_id !== excludeBiayaBahanId)
    : allMutasi;
  const forBahan = others.filter((m) => m.bahan_id === resolved.bahan.id);
  const biaya = hitungBiayaFifoKeluar(forBahan, qty);
  if (!biaya.ok) {
    return {
      ok: false,
      error: `Stok "${resolved.bahan.nama}": ${biaya.error}`,
    };
  }
  return {
    ok: true,
    bahan: resolved.bahan,
    hargaSatuan: biaya.hargaSatuan,
    total: biaya.total,
    tersedia: biaya.tersedia,
  };
}

/**
 * Resolve harga FIFO berurutan untuk banyak baris (satu batch paste).
 * Baris yang sama bahan saling mengurangi stok virtual.
 */
export async function resolveHargaAktualBatch(
  client: Client,
  rows: { nama_barang: string; qty: number }[],
): Promise<
  | {
      ok: true;
      items: {
        nama_barang: string;
        qty: number;
        hargaSatuan: number;
        satuanMaster: string;
        bahanId: string;
      }[];
    }
  | { ok: false; error: string }
> {
  const master = await loadMaster(client);
  const aliases = await loadAliases(client);
  const allMutasi = await loadAllMutasi(client);
  const working = allMutasi.map((m) => ({ ...m }));
  const items: {
    nama_barang: string;
    qty: number;
    hargaSatuan: number;
    satuanMaster: string;
    bahanId: string;
  }[] = [];

  for (const row of rows) {
    const resolved = resolveBahanMaster(
      master,
      row.nama_barang,
      "",
      aliases,
    );
    if (!resolved.ok) return { ok: false, error: resolved.error };

    const forBahan = working.filter((m) => m.bahan_id === resolved.bahan.id);
    const biaya = hitungBiayaFifoKeluar(forBahan, row.qty);
    if (!biaya.ok) {
      return {
        ok: false,
        error: `"${resolved.bahan.nama}": ${biaya.error}`,
      };
    }

    items.push({
      nama_barang: row.nama_barang,
      qty: row.qty,
      hargaSatuan: biaya.hargaSatuan,
      satuanMaster: resolved.bahan.satuan || "pcs",
      bahanId: resolved.bahan.id,
    });

    // Virtual keluar agar baris berikutnya melihat stok tersisa
    working.push({
      id: `virtual-${items.length}`,
      bahan_id: resolved.bahan.id,
      jenis: "keluar",
      qty: row.qty,
      harga_satuan: biaya.hargaSatuan,
      tanggal: todayLocalISO(),
      created_at: new Date().toISOString(),
      biaya_bahan_id: null,
    });
  }

  return { ok: true, items };
}

/** @deprecated pakai resolveHargaAktualDariStok — tetap ada untuk kompatibilitas. */
export async function cekStokUntukKeluar(
  client: Client,
  namaBarang: string,
  qty: number,
  excludeBiayaBahanId?: string | null,
): Promise<SyncAktualResult> {
  const r = await resolveHargaAktualDariStok(
    client,
    namaBarang,
    qty,
    excludeBiayaBahanId,
  );
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

/**
 * Sinkron mutasi keluar dari baris Aktual + dari_gudang.
 * Tanpa dari_gudang = input manual (masa transisi), tidak potong stok.
 */
export async function syncAktualStokKeluar(
  client: Client,
  row: Pick<
    BiayaBahanPekerjaan,
    | "id"
    | "nama_barang"
    | "qty"
    | "status"
    | "dari_gudang"
    | "tanggal_beli"
    | "keterangan"
  > & { harga_beli?: number },
  opts?: { createdBy?: string | null; labelProyek?: string },
): Promise<SyncAktualResult> {
  const needKeluar = row.status === "dibeli" && Boolean(row.dari_gudang);

  if (!needKeluar) {
    await client.from("stok_mutasi").delete().eq("biaya_bahan_id", row.id);
    return { ok: true };
  }

  const qty = Number(row.qty) || 0;
  const harga = await resolveHargaAktualDariStok(
    client,
    row.nama_barang,
    qty,
    row.id,
  );
  if (!harga.ok) return { ok: false, error: harga.error };

  const ket = [
    opts?.labelProyek || "",
    row.keterangan?.trim() || "Aktual dari gudang",
    harga.hargaSatuan > 0 ? `@ ${harga.hargaSatuan}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const createdBy = opts?.createdBy ? { created_by: opts.createdBy } : {};
  const { data: existing } = await client
    .from("stok_mutasi")
    .select("id")
    .eq("biaya_bahan_id", row.id)
    .maybeSingle();

  const payload = {
    bahan_id: harga.bahan.id,
    jenis: "keluar" as const,
    qty,
    tanggal: row.tanggal_beli || todayLocalISO(),
    keterangan: ket,
    sumber: "aktual" as const,
    harga_satuan: harga.hargaSatuan,
  };

  if (existing?.id) {
    const { error } = await client
      .from("stok_mutasi")
      .update(payload)
      .eq("id", existing.id);
    if (error) return { ok: false, error: error.message };
  } else {
    const { error } = await client.from("stok_mutasi").insert({
      ...payload,
      biaya_bahan_id: row.id,
      ...createdBy,
    });
    if (error) return { ok: false, error: error.message };
  }

  return { ok: true };
}

/** Item PO diterima yang belum punya mutasi (belum cocok master). */
export async function listPoItemBelumTerpetakan(client: Client): Promise<
  {
    po_nomor: string;
    uraian: string;
    ukuran: string;
    qty: number;
  }[]
> {
  const { data: pos, error } = await client
    .from("po_bahan")
    .select("id, nomor")
    .eq("status", "diterima");
  if (error) throw new Error(error.message);
  if (!pos?.length) return [];

  const poIds = pos.map((p) => p.id);
  const nomorById = Object.fromEntries(pos.map((p) => [p.id, p.nomor]));

  const { data: items, error: iErr } = await client
    .from("po_bahan_item")
    .select("id, po_bahan_id, uraian, ukuran, qty")
    .in("po_bahan_id", poIds);
  if (iErr) throw new Error(iErr.message);

  const { data: mutasi, error: mErr } = await client
    .from("stok_mutasi")
    .select("po_bahan_item_id")
    .in("po_bahan_id", poIds)
    .not("po_bahan_item_id", "is", null);
  if (mErr) throw new Error(mErr.message);

  const linked = new Set(
    (mutasi ?? []).map((m) => m.po_bahan_item_id).filter(Boolean) as string[],
  );

  return (items ?? [])
    .filter((it) => !linked.has(it.id) && Number(it.qty) > 0)
    .map((it) => ({
      po_nomor: nomorById[it.po_bahan_id] ?? "—",
      uraian: it.uraian,
      ukuran: it.ukuran || "",
      qty: Number(it.qty) || 0,
    }));
}

export function labelSumberMutasi(
  sumber: StokMutasi["sumber"] | string | null | undefined,
) {
  if (sumber === "po") return "PO";
  if (sumber === "aktual") return "Aktual";
  if (sumber === "awal") return "Stok awal";
  return "Lainnya";
}
