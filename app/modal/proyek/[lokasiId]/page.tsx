import Link from "next/link";
import { notFound } from "next/navigation";

import { AppShell } from "@/components/app-shell";
import { OwnerSecret } from "@/components/edit-auth/owner-secret";
import {
  PenawaranKeuanganPanel,
  type SuratJalanWithItems,
} from "@/components/modal/penawaran-keuangan-panel";
import { PekerjaanListManager } from "@/components/pekerjaan/pekerjaan-list-manager";
import type {
  InvoicePenawaran,
  PembayaranPenawaran,
} from "@/lib/database.types";
import { formatCurrency } from "@/lib/format";
import { mergePekerjaanOpsi } from "@/lib/pekerjaan-opsi-store";
import { loadStagesForPekerjaan } from "@/lib/pekerjaan-stages";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ lokasiId: string }> };

/** Modal per proyek: bahan/ongkos + pembayaran, invoice, surat jalan per penawaran. */
export default async function ModalProyekPage({ params }: Props) {
  const { lokasiId } = await params;
  const supabase = createSupabaseServerClient();

  const { data: lokasi } = await supabase
    .from("lokasi")
    .select("id, alamat, kontraktor_id")
    .eq("id", lokasiId)
    .maybeSingle();

  if (!lokasi) notFound();

  const [{ data: kontraktor }, penawaranRes, pkRes] = await Promise.all([
    supabase
      .from("kontraktor")
      .select("nama")
      .eq("id", lokasi.kontraktor_id)
      .maybeSingle(),
    supabase
      .from("penawaran")
      .select("id, nomor, nama, nilai_total, jumlah_harga, diskon, tanggal")
      .eq("lokasi_id", lokasiId)
      .order("tanggal", { ascending: true }),
    supabase
      .from("pekerjaan")
      .select("*")
      .eq("lokasi_id", lokasiId)
      .not("penawaran_id", "is", null)
      .order("created_at", { ascending: true }),
  ]);

  const pekerjaanList = (pkRes.data ?? []).map(mergePekerjaanOpsi);
  const stageEntries = await Promise.all(
    pekerjaanList.map(
      async (item) =>
        [
          item.id,
          await loadStagesForPekerjaan(supabase, item.id, item.tipe),
        ] as const,
    ),
  );

  const penawaranList = penawaranRes.data ?? [];
  const penawaranIds = penawaranList.map((p) => p.id);

  const pembayaranByPenawaran = new Map<string, PembayaranPenawaran[]>();
  const invoicesByPenawaran = new Map<string, InvoicePenawaran[]>();
  const suratJalanByPenawaran = new Map<string, SuratJalanWithItems[]>();

  if (penawaranIds.length > 0) {
    const [payRes, invRes, sjRes] = await Promise.all([
      supabase
        .from("pembayaran_penawaran")
        .select("*")
        .in("penawaran_id", penawaranIds)
        .order("tanggal_bayar", { ascending: false }),
      supabase
        .from("invoice_penawaran")
        .select("*")
        .in("penawaran_id", penawaranIds)
        .order("tanggal", { ascending: true }),
      supabase
        .from("surat_jalan")
        .select("*")
        .in("penawaran_id", penawaranIds)
        .order("tanggal", { ascending: false }),
    ]);

    for (const row of (payRes.data ?? []) as PembayaranPenawaran[]) {
      const list = pembayaranByPenawaran.get(row.penawaran_id) ?? [];
      list.push(row);
      pembayaranByPenawaran.set(row.penawaran_id, list);
    }
    for (const row of (invRes.data ?? []) as InvoicePenawaran[]) {
      const list = invoicesByPenawaran.get(row.penawaran_id) ?? [];
      list.push(row);
      invoicesByPenawaran.set(row.penawaran_id, list);
    }

    const sjRows = sjRes.data ?? [];
    const sjWithItems = await Promise.all(
      sjRows.map(async (sj) => {
        const { data: items } = await supabase
          .from("surat_jalan_item")
          .select("*")
          .eq("surat_jalan_id", sj.id)
          .order("created_at", { ascending: true });
        return { ...sj, items: items ?? [] } as SuratJalanWithItems;
      }),
    );
    for (const sj of sjWithItems) {
      const list = suratJalanByPenawaran.get(sj.penawaran_id) ?? [];
      list.push(sj);
      suratJalanByPenawaran.set(sj.penawaran_id, list);
    }
  }

  const penawaranMap = Object.fromEntries(penawaranList.map((p) => [p.id, p]));

  return (
    <AppShell
      title="Modal proyek"
      description={`${kontraktor?.nama ?? "Kontraktor"} / ${lokasi.alamat}`}
    >
      <div className="mb-4 flex flex-wrap gap-3 text-sm">
        <Link href="/modal" className="text-black underline">
          ← List Modal
        </Link>
        <Link href={`/proyek/${lokasi.id}`} className="text-black underline">
          Lihat penawaran proyek
        </Link>
      </div>

      <OwnerSecret
        lockedTitle="Modal & keuangan — hanya pemilik"
        lockedHint="Masukkan sandi edit untuk bahan, ongkos, pembayaran, invoice, dan surat jalan."
      >
        {penawaranList.length === 0 ? (
          <p className="rounded-2xl border bg-white p-6 text-sm text-slate-600 shadow-sm">
            Belum ada penawaran di proyek ini.{" "}
            <Link href={`/proyek/${lokasi.id}`} className="underline">
              Buat penawaran
            </Link>
            .
          </p>
        ) : (
          <div className="space-y-10">
            {penawaranList.map((p) => {
              const items = pekerjaanList.filter(
                (pk) => pk.penawaran_id === p.id,
              );
              const stages = Object.fromEntries(
                items.map((item) => [
                  item.id,
                  stageEntries.find(([id]) => id === item.id)?.[1] ?? {},
                ]),
              );
              return (
                <section key={p.id} className="space-y-4">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                    <p className="text-xs uppercase tracking-wide text-slate-500">
                      Penawaran
                    </p>
                    <h2 className="mt-0.5 text-lg font-semibold text-black">
                      {p.nama || p.nomor}
                    </h2>
                    <p className="text-sm text-slate-600">
                      {p.nomor} · {items.length} item · nilai{" "}
                      {formatCurrency(Number(p.nilai_total))}
                    </p>
                    <p className="mt-1 text-xs">
                      <Link
                        href={`/proyek/${lokasi.id}/penawaran/${p.id}`}
                        className="underline"
                      >
                        Buka detail penawaran (item) →
                      </Link>
                    </p>
                  </div>

                  <PenawaranKeuanganPanel
                    penawaranId={p.id}
                    penawaranNomor={p.nomor}
                    penawaranNama={p.nama}
                    nilaiTotal={Number(p.nilai_total) || 0}
                    jumlahHarga={
                      Number(p.jumlah_harga) || Number(p.nilai_total) || 0
                    }
                    diskon={Number(p.diskon) || 0}
                    kontraktorNama={kontraktor?.nama ?? "Kontraktor"}
                    alamatProyek={lokasi.alamat}
                    initialPembayaran={pembayaranByPenawaran.get(p.id) ?? []}
                    initialInvoices={invoicesByPenawaran.get(p.id) ?? []}
                    initialSuratJalan={suratJalanByPenawaran.get(p.id) ?? []}
                    initialPekerjaan={items}
                  />

                  {items.length > 0 ? (
                    <div className="space-y-2">
                      <h3 className="text-base font-semibold text-black">
                        Bahan &amp; ongkos
                      </h3>
                      <PekerjaanListManager
                        lokasiId={lokasi.id}
                        penawaranId={p.id}
                        alamatProyek={lokasi.alamat}
                        kontraktorNama={kontraktor?.nama ?? "Kontraktor"}
                        kontraktorId={lokasi.kontraktor_id}
                        variant="modal"
                        embedded
                        initialPekerjaan={items}
                        initialStagesByPekerjaan={stages}
                      />
                    </div>
                  ) : (
                    <p className="rounded-xl border bg-white p-4 text-sm text-slate-600">
                      Belum ada item. Tambah dari detail penawaran.
                    </p>
                  )}
                </section>
              );
            })}

            {pekerjaanList.some(
              (pk) => pk.penawaran_id && !penawaranMap[pk.penawaran_id],
            ) ? (
              <PekerjaanListManager
                lokasiId={lokasi.id}
                alamatProyek={lokasi.alamat}
                kontraktorNama={kontraktor?.nama ?? "Kontraktor"}
                kontraktorId={lokasi.kontraktor_id}
                variant="modal"
                embedded
                initialPekerjaan={pekerjaanList.filter(
                  (pk) => pk.penawaran_id && !penawaranMap[pk.penawaran_id],
                )}
                initialStagesByPekerjaan={Object.fromEntries(stageEntries)}
              />
            ) : null}
          </div>
        )}
      </OwnerSecret>
    </AppShell>
  );
}
