import type { BahanAlias, BahanMaster } from "@/lib/database.types";
import { keyBahanNamaUkuran } from "@/lib/excel-paste";

export type BahanAliasRow = Pick<BahanAlias, "id" | "bahan_id" | "alias">;

export function labelBahanMaster(bahan: Pick<BahanMaster, "nama" | "ukuran">) {
  const ukuran = (bahan.ukuran || "").trim();
  return ukuran ? `${bahan.nama.trim()} · ${ukuran}` : bahan.nama.trim();
}

/** Pecah "Nama · Ukuran" dari label combobox / ketikan. */
export function parseLabelBahan(raw: string): { nama: string; ukuran: string } {
  const t = raw.trim();
  const sep = " · ";
  const idx = t.indexOf(sep);
  if (idx === -1) return { nama: t, ukuran: "" };
  return {
    nama: t.slice(0, idx).trim(),
    ukuran: t.slice(idx + sep.length).trim(),
  };
}

export type BahanSaran = {
  bahan: BahanMaster;
  label: string;
  matchVia: "nama" | "ukuran" | "alias";
  aliasText?: string;
};

export function bangunSaranBahan(
  master: BahanMaster[],
  aliases: BahanAliasRow[],
  query: string,
  limit = 12,
): BahanSaran[] {
  const q = query.trim().toLowerCase();
  const aktif = master.filter((b) => b.aktif);
  const aliasByBahan = new Map<string, string[]>();
  for (const a of aliases) {
    const list = aliasByBahan.get(a.bahan_id) ?? [];
    list.push(a.alias);
    aliasByBahan.set(a.bahan_id, list);
  }

  if (!q) {
    return aktif.slice(0, limit).map((bahan) => ({
      bahan,
      label: labelBahanMaster(bahan),
      matchVia: "nama" as const,
    }));
  }

  const out: BahanSaran[] = [];
  const seen = new Set<string>();

  for (const bahan of aktif) {
    const label = labelBahanMaster(bahan);
    const namaL = bahan.nama.toLowerCase();
    const ukuranL = (bahan.ukuran || "").toLowerCase();
    const labelL = label.toLowerCase();
    let matchVia: BahanSaran["matchVia"] | null = null;
    let aliasText: string | undefined;

    if (labelL.includes(q) || namaL.includes(q)) matchVia = "nama";
    else if (ukuranL && ukuranL.includes(q)) matchVia = "ukuran";
    else {
      const als = aliasByBahan.get(bahan.id) ?? [];
      const hit = als.find((a) => a.toLowerCase().includes(q));
      if (hit) {
        matchVia = "alias";
        aliasText = hit;
      }
    }

    if (!matchVia) continue;
    if (seen.has(bahan.id)) continue;
    seen.add(bahan.id);
    out.push({ bahan, label, matchVia, aliasText });
    if (out.length >= limit) break;
  }

  return out;
}

export function resolveBahanDenganAlias(
  master: BahanMaster[],
  aliases: BahanAliasRow[],
  namaRaw: string,
  ukuranRaw = "",
):
  | { ok: true; bahan: BahanMaster }
  | { ok: false; error: string } {
  const parsed = ukuranRaw.trim()
    ? { nama: namaRaw.trim(), ukuran: ukuranRaw.trim() }
    : parseLabelBahan(namaRaw);
  const n = parsed.nama;
  const ukuran = parsed.ukuran;
  if (!n) return { ok: false, error: "Nama kosong" };

  const aktif = master.filter((b) => b.aktif);

  const exact = aktif.find(
    (b) =>
      keyBahanNamaUkuran(b.nama, b.ukuran || "") ===
      keyBahanNamaUkuran(n, ukuran),
  );
  if (exact) return { ok: true, bahan: exact };

  // Label resmi penuh tanpa ukuran terpisah
  const byLabel = aktif.find(
    (b) => labelBahanMaster(b).toLowerCase() === namaRaw.trim().toLowerCase(),
  );
  if (byLabel) return { ok: true, bahan: byLabel };

  const aliasHit = aliases.find(
    (a) => a.alias.trim().toLowerCase() === namaRaw.trim().toLowerCase(),
  );
  if (aliasHit) {
    const bahan = aktif.find((b) => b.id === aliasHit.bahan_id);
    if (bahan) return { ok: true, bahan };
  }

  if (ukuran) {
    return {
      ok: false,
      error: `Tidak ada di katalog stok: "${n}" · ${ukuran}`,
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
    error: `"${n}" punya beberapa ukuran di katalog — pilih dari daftar (nama · ukuran) atau samakan alias`,
  };
}
