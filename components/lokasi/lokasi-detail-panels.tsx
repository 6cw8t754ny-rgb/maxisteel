"use client";

import Link from "next/link";

type Props = { lokasiId: string };

/** Panel lama diganti alur Penawaran. DP/cicilan/invoice/SJ ada di detail penawaran. */
export function LokasiDetailPanels({ lokasiId }: Props) {
  return (
    <div className="rounded-2xl border bg-white p-6 shadow-sm">
      <h2 className="text-lg font-semibold text-black">Penawaran & keuangan</h2>
      <p className="mt-2 text-sm text-black">
        Downpayment, cicilan, pelunasan, invoice, dan surat jalan sekarang dikelola per{" "}
        <strong>penawaran</strong>, bukan per lokasi.
      </p>
      <Link
        href={`/proyek/${lokasiId}`}
        className="mt-4 inline-block rounded-xl border border-slate-900 bg-slate-200 px-4 py-2 text-sm text-black"
      >
        Buka daftar penawaran →
      </Link>
    </div>
  );
}
