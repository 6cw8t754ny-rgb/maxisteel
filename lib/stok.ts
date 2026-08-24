import type { BahanMaster, StokMutasi } from "@/lib/database.types";
import { formatCurrency, formatQty } from "@/lib/format";

export type StokKartu = {
  bahan: BahanMaster;
  qtyMasuk: number;
  qtyKeluar: number;
  qtyTersedia: number;
  /** Nilai sisa stok (FIFO: layer masuk × harga beli aktual). */
  nilaiEstimasi: number;
  /** Harga beli dari PO/masuk terakhir (untuk referensi). */
  hargaTerakhir: number;
  status: "aman" | "menipis" | "habis";
};

type MutasiNilai = Pick<
  StokMutasi,
  "bahan_id" | "jenis" | "qty" | "harga_satuan" | "tanggal" | "created_at"
>;

export function hitungSaldoDariMutasi(
  mutasi: Pick<StokMutasi, "bahan_id" | "jenis" | "qty">[],
): Map<string, { masuk: number; keluar: number }> {
  const map = new Map<string, { masuk: number; keluar: number }>();
  for (const row of mutasi) {
    const cur = map.get(row.bahan_id) ?? { masuk: 0, keluar: 0 };
    const q = Number(row.qty) || 0;
    if (row.jenis === "masuk") cur.masuk += q;
    else cur.keluar += q;
    map.set(row.bahan_id, cur);
  }
  return map;
}

function sortMutasiChrono<T extends Pick<StokMutasi, "tanggal" | "created_at">>(
  mutasi: T[],
): T[] {
  return [...mutasi].sort((a, b) => {
    const ta = `${a.tanggal}|${a.created_at || ""}`;
    const tb = `${b.tanggal}|${b.created_at || ""}`;
    return ta.localeCompare(tb);
  });
}

/**
 * Nilai sisa stok FIFO: keluar memotong batch masuk tertua dulu,
 * tiap sisa batch tetap di harga beli aktualnya.
 */
export function hitungNilaiStokFifo(
  mutasi: Pick<
    StokMutasi,
    "jenis" | "qty" | "harga_satuan" | "tanggal" | "created_at"
  >[],
): { qty: number; nilai: number; hargaTerakhir: number } {
  type Layer = { qty: number; harga: number };
  const layers: Layer[] = [];
  let hargaTerakhir = 0;

  for (const m of sortMutasiChrono(mutasi)) {
    const q = Number(m.qty) || 0;
    if (q <= 0) continue;
    if (m.jenis === "masuk") {
      const h = Number(m.harga_satuan) || 0;
      layers.push({ qty: q, harga: h });
      if (h > 0) hargaTerakhir = h;
    } else {
      let need = q;
      while (need > 1e-9 && layers.length > 0) {
        const layer = layers[0]!;
        const take = Math.min(layer.qty, need);
        layer.qty = Math.round((layer.qty - take) * 1000) / 1000;
        need = Math.round((need - take) * 1000) / 1000;
        if (layer.qty <= 1e-9) layers.shift();
      }
    }
  }

  const qty = Math.round(layers.reduce((a, l) => a + l.qty, 0) * 1000) / 1000;
  const nilai = Math.round(layers.reduce((a, l) => a + l.qty * l.harga, 0));
  return { qty, nilai, hargaTerakhir };
}

/** Harga beli dari mutasi masuk terakhir (bukan rata-rata). */
export function hitungHargaBeliTerakhir(
  mutasi: Pick<
    StokMutasi,
    "jenis" | "qty" | "harga_satuan" | "tanggal" | "created_at"
  >[],
): number {
  const masuk = sortMutasiChrono(mutasi).filter(
    (m) => m.jenis === "masuk" && (Number(m.harga_satuan) || 0) > 0,
  );
  if (masuk.length === 0) return 0;
  return Number(masuk[masuk.length - 1]!.harga_satuan) || 0;
}

export function bangunKartuStok(
  bahanList: BahanMaster[],
  mutasi: MutasiNilai[],
): StokKartu[] {
  const byBahan = new Map<string, MutasiNilai[]>();
  for (const m of mutasi) {
    const list = byBahan.get(m.bahan_id) ?? [];
    list.push(m);
    byBahan.set(m.bahan_id, list);
  }

  return bahanList
    .filter((b) => b.aktif)
    .map((bahan) => {
      const rows = byBahan.get(bahan.id) ?? [];
      const s = hitungSaldoDariMutasi(rows).get(bahan.id) ?? {
        masuk: 0,
        keluar: 0,
      };
      const fifo = hitungNilaiStokFifo(rows);
      const qtyTersedia = Math.round((s.masuk - s.keluar) * 1000) / 1000;
      const min = Number(bahan.stok_min) || 0;
      let status: StokKartu["status"] = "aman";
      if (qtyTersedia <= 0) status = "habis";
      else if (qtyTersedia < min) status = "menipis";
      return {
        bahan,
        qtyMasuk: s.masuk,
        qtyKeluar: s.keluar,
        qtyTersedia,
        nilaiEstimasi: fifo.nilai,
        hargaTerakhir:
          fifo.hargaTerakhir || Number(bahan.harga_acuan) || 0,
        status,
      };
    })
    .sort(
      (a, b) =>
        a.bahan.nama.localeCompare(b.bahan.nama) ||
        a.bahan.ukuran.localeCompare(b.bahan.ukuran),
    );
}

export function ringkasStok(kartu: StokKartu[]) {
  return {
    jenis: kartu.length,
    menipis: kartu.filter((k) => k.status === "menipis").length,
    habis: kartu.filter((k) => k.status === "habis").length,
    nilaiTotal: kartu.reduce((acc, k) => acc + k.nilaiEstimasi, 0),
  };
}

export function labelStatusStok(status: StokKartu["status"]) {
  if (status === "habis") return "Habis";
  if (status === "menipis") return "Menipis";
  return "Aman";
}

export function labelJenisMutasi(jenis: StokMutasi["jenis"]) {
  return jenis === "masuk" ? "Masuk" : "Keluar";
}

export function labelQtyMutasi(jenis: StokMutasi["jenis"], qty: number) {
  const q = formatQty(qty);
  return jenis === "masuk" ? `+${q}` : `−${q}`;
}

export function labelNilaiStok(n: number) {
  return formatCurrency(n);
}
