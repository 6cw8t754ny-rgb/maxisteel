import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { HargaBeliList } from "@/components/dokumen/harga-beli-list";
import { todayLocalISO } from "@/lib/format";
import {
  HARI_RENTANG_HARGA_BELI,
  tanggalAwalRentang,
  type HargaBeliTransaksi,
} from "@/lib/harga-beli";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function isMissingColumnError(message: string) {
  const lower = message.toLowerCase();
  return (
    lower.includes("harga_satuan") ||
    lower.includes("does not exist") ||
    lower.includes("schema cache")
  );
}

export default async function DokumenHargaBeliPage() {
  const supabase = createSupabaseServerClient();
  const akhirISO = todayLocalISO();
  const awalISO = tanggalAwalRentang(akhirISO, HARI_RENTANG_HARGA_BELI);

  const poRes = await supabase
    .from("po_bahan")
    .select("id, nomor, tanggal, supplier")
    .gte("tanggal", awalISO)
    .lte("tanggal", akhirISO)
    .order("tanggal", { ascending: false });

  let errMsg = poRes.error?.message ?? null;
  const transaksi: HargaBeliTransaksi[] = [];

  if (!poRes.error) {
    const pos = poRes.data ?? [];
    if (pos.length > 0) {
      const ids = pos.map((p) => p.id);
      const itemRes = await supabase
        .from("po_bahan_item")
        .select("po_bahan_id, uraian, ukuran, qty, harga_satuan")
        .in("po_bahan_id", ids);

      if (itemRes.error && isMissingColumnError(itemRes.error.message)) {
        errMsg =
          "Kolom harga satuan belum ada. Jalankan migrasi PO harga dulu.";
      } else if (itemRes.error) {
        errMsg = itemRes.error.message;
      } else {
        const poMap = Object.fromEntries(pos.map((p) => [p.id, p]));
        for (const it of itemRes.data ?? []) {
          const po = poMap[it.po_bahan_id];
          if (!po) continue;
          const harga = Number(it.harga_satuan) || 0;
          if (harga <= 0) continue;
          transaksi.push({
            barang: it.uraian || "",
            ukuran: it.ukuran || "",
            supplier: po.supplier || "",
            hargaSatuan: harga,
            qty: Number(it.qty) || 0,
            nomorPo: po.nomor,
            tanggal: po.tanggal,
          });
        }
      }
    }
  }

  return (
    <AppShell
      title="Harga beli"
      description={`Harga termurah dari PO Bahan ${HARI_RENTANG_HARGA_BELI} hari terakhir (per supplier).`}
    >
      <div className="mb-4 flex flex-wrap gap-2">
        <Link
          href="/dokumen"
          className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm text-black"
        >
          Daftar dokumen
        </Link>
        <span className="rounded-full border border-slate-900 bg-slate-200 px-3 py-1.5 text-sm text-black">
          Harga beli
        </span>
      </div>

      {errMsg ? (
        <p className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-black">
          {errMsg}
        </p>
      ) : null}

      <HargaBeliList
        awalISO={awalISO}
        akhirISO={akhirISO}
        transaksi={transaksi}
      />
    </AppShell>
  );
}
