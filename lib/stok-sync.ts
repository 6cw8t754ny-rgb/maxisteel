import type { SupabaseClient } from "@supabase/supabase-js";

import type {
  BahanMaster,
  BiayaBahanPekerjaan,
  Database,
  PoBahan,
  PoBahanItem,
  StokMutasi,
} from "@/lib/database.types";
import { keyBahanNamaUkuran } from "@/lib/excel-paste";
import { formatQty, todayLocalISO } from "@/lib/format";
import { hitungHargaBeliTerakhir, hitungSaldoDariMutasi } from "@/lib/stok";

type Client = SupabaseClient<Database>;

export type ResolveBahanResult =
  | { ok: true; bahan: BahanMaster }
  | { ok: false; error: string };

export function resolveBahanMaster(
  master: BahanMaster[],
  nama: string,
  ukuran = "",
): ResolveBahanResult {
  const aktif = master.filter((b) => b.aktif);
  const n = nama.trim();
  if (!n) return { ok: false, error: "Nama kosong" };

  const exact = aktif.find(
    (b) => keyBahanNamaUkuran(b.nama, b.ukuran || "") === keyBahanNamaUkuran(n, ukuran),
  );
  if (exact) return { ok: true, bahan: exact };

  if (ukuran.trim()) {
    return {
      ok: false,
      error: `Tidak ada di katalog stok: "${n}" · ${ukuran.trim()}`,
    };
  }

  const sameName = aktif.filter(
    (b) => b.nama.trim().toLowerCase() === n.toLowerCase(),
  );
  if (sameName.length === 1) return { ok: true, bahan: sameName[0]! };
  if (sameName.length === 0) {
    return { ok: false, error: `Tidak ada di katalog stok: "${n}"` };
  }
  return {
    ok: false,
    error: `"${n}" punya beberapa ukuran di katalog — samakan nama+ukuran dengan master`,
  };
}

async function loadMaster(client: Client): Promise<BahanMaster[]> {
  const { data, error } = await client
    .from("bahan_master")
    .select("*")
    .eq("aktif", true);
  if (error) throw new Error(error.message);
  return (data ?? []) as BahanMaster[];
}

async function loadAllMutasi(
  client: Client,
): Promise<Pick<StokMutasi, "bahan_id" | "jenis" | "qty" | "id" | "biaya_bahan_id">[]> {
  const { data, error } = await client
    .from("stok_mutasi")
    .select("id, bahan_id, jenis, qty, biaya_bahan_id");
  if (error) throw new Error(error.message);
  return (data ?? []) as Pick<
    StokMutasi,
    "bahan_id" | "jenis" | "qty" | "id" | "biaya_bahan_id"
  >[];
}

function qtyTersedia(
  mutasi: Pick<StokMutasi, "bahan_id" | "jenis" | "qty">[],
  bahanId: string,
): number {
  const s = hitungSaldoDariMutasi(mutasi).get(bahanId) ?? {
    masuk: 0,
    keluar: 0,
  };
  return Math.round((s.masuk - s.keluar) * 1000) / 1000;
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
  const unmatched: SyncPoResult["unmatched"] = [];
  const keepItemIds: string[] = [];
  const affectedBahan = new Set<string>();
  const createdBy = opts?.createdBy ? { created_by: opts.createdBy } : {};

  for (const item of itemRows) {
    const qty = Number(item.qty) || 0;
    if (qty <= 0) continue;
    const resolved = resolveBahanMaster(master, item.uraian, item.ukuran || "");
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

export type SyncAktualResult =
  | { ok: true }
  | { ok: false; error: string };

/** Cek stok cukup sebelum simpan Aktual dari gudang. */
export async function cekStokUntukKeluar(
  client: Client,
  namaBarang: string,
  qty: number,
  excludeBiayaBahanId?: string | null,
): Promise<SyncAktualResult> {
  if (qty <= 0) {
    return { ok: false, error: "Qty harus > 0 untuk ambil dari gudang." };
  }
  const master = await loadMaster(client);
  const resolved = resolveBahanMaster(master, namaBarang, "");
  if (!resolved.ok) return { ok: false, error: resolved.error };

  const allMutasi = await loadAllMutasi(client);
  const others = excludeBiayaBahanId
    ? allMutasi.filter((m) => m.biaya_bahan_id !== excludeBiayaBahanId)
    : allMutasi;
  const tersedia = qtyTersedia(others, resolved.bahan.id);
  if (qty > tersedia + 1e-9) {
    return {
      ok: false,
      error: `Stok "${resolved.bahan.nama}" tidak cukup. Tersedia ${formatQty(tersedia)}, diminta ${formatQty(qty)}.`,
    };
  }
  return { ok: true };
}

/** Sinkron mutasi keluar dari baris biaya bahan (Aktual + dari_gudang). */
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
  >,
  opts?: { createdBy?: string | null; labelProyek?: string },
): Promise<SyncAktualResult> {
  const needKeluar = row.status === "dibeli" && Boolean(row.dari_gudang);

  if (!needKeluar) {
    await client.from("stok_mutasi").delete().eq("biaya_bahan_id", row.id);
    return { ok: true };
  }

  const qty = Number(row.qty) || 0;
  if (qty <= 0) {
    return { ok: false, error: "Qty harus > 0 untuk ambil dari gudang." };
  }

  const master = await loadMaster(client);
  const resolved = resolveBahanMaster(master, row.nama_barang, "");
  if (!resolved.ok) return { ok: false, error: resolved.error };

  const allMutasi = await loadAllMutasi(client);
  const others = allMutasi.filter((m) => m.biaya_bahan_id !== row.id);
  const tersedia = qtyTersedia(others, resolved.bahan.id);
  if (qty > tersedia + 1e-9) {
    return {
      ok: false,
      error: `Stok "${resolved.bahan.nama}" tidak cukup. Tersedia ${formatQty(tersedia)}, diminta ${formatQty(qty)}.`,
    };
  }

  const ket = [
    opts?.labelProyek || "",
    row.keterangan?.trim() || "Aktual dari gudang",
  ]
    .filter(Boolean)
    .join(" · ");

  const createdBy = opts?.createdBy ? { created_by: opts.createdBy } : {};
  const { data: existing } = await client
    .from("stok_mutasi")
    .select("id")
    .eq("biaya_bahan_id", row.id)
    .maybeSingle();

  if (existing?.id) {
    const { error } = await client
      .from("stok_mutasi")
      .update({
        bahan_id: resolved.bahan.id,
        jenis: "keluar",
        qty,
        tanggal: row.tanggal_beli || todayLocalISO(),
        keterangan: ket,
        sumber: "aktual",
      })
      .eq("id", existing.id);
    if (error) return { ok: false, error: error.message };
  } else {
    const { error } = await client.from("stok_mutasi").insert({
      bahan_id: resolved.bahan.id,
      jenis: "keluar",
      qty,
      tanggal: row.tanggal_beli || todayLocalISO(),
      keterangan: ket,
      sumber: "aktual",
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
