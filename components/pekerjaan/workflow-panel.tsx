"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { CatDasarBahanPicker } from "@/components/pekerjaan/cat-dasar-bahan-picker";
import { DownpaymentPicker } from "@/components/pekerjaan/downpayment-picker";
import { InvoicePicker } from "@/components/pekerjaan/invoice-picker";
import { KetersediaanBahanPicker } from "@/components/pekerjaan/ketersediaan-bahan-picker";
import { PelunasanPembayaranPicker } from "@/components/pekerjaan/pelunasan-pembayaran-picker";
import { PerakitanTipePicker } from "@/components/pekerjaan/perakitan-tipe-picker";
import { StageStatusPicker } from "@/components/pekerjaan/stage-status-picker";
import { ProgressBar } from "@/components/ui/progress-bar";
import { StatusBadge } from "@/components/ui/status-badge";
import type { InvoicePenawaran, Pekerjaan, PembayaranPenawaran, Penawaran } from "@/lib/database.types";
import {
  loadStagesForPekerjaan,
  type PekerjaanStages,
  type StageTable,
  updateStageStatus,
} from "@/lib/pekerjaan-stages";
import {
  isMissingColumnError,
  isOpsiLockError,
  mergePekerjaanOpsi,
  setLocalCatDasarBahan,
  setLocalInvoice,
  setLocalKetersediaanBahan,
  setLocalOpsiDownpayment,
  setLocalPelunasan,
} from "@/lib/pekerjaan-opsi-store";
import {
  opsiDownpaymentDariRingkasan,
  opsiInvoiceDariDokumen,
  opsiPelunasanDariRingkasan,
  ringkasanKeuanganPenawaran,
} from "@/lib/penawaran";
import {
  catDasarAtauBelum,
  downpaymentAtauTidak,
  hitungPersentaseItemPekerjaan,
  invoiceAtauBelum,
  pelunasanAtauBelum,
  tipePerakitanAtauWorkshop,
  BOBOT_JASA_BAHAN_ITEM,
  BOBOT_JASA_ITEM,
  type KetersediaanBahan,
  type OpsiCatDasarBahan,
  type OpsiDownpayment,
  type OpsiInvoice,
  type PelunasanPembayaran,
  type StatusTahap,
  type TipePerakitan,
} from "@/lib/workflow";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = { pekerjaanId: string };

export function WorkflowPanel({ pekerjaanId }: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [pekerjaan, setPekerjaan] = useState<Pekerjaan | null>(null);
  const [stages, setStages] = useState<PekerjaanStages>({});
  const [penawaranFinance, setPenawaranFinance] = useState<{
    penawaran: Penawaran;
    pembayaran: PembayaranPenawaran[];
    invoices: InvoicePenawaran[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data: pk, error: pkErr } = await supabase
      .from("pekerjaan")
      .select("*")
      .eq("id", pekerjaanId)
      .maybeSingle();

    if (pkErr || !pk) {
      setError(pkErr?.message ?? "Pekerjaan tidak ditemukan");
      return;
    }

    setPekerjaan(mergePekerjaanOpsi(pk));
    setStages(await loadStagesForPekerjaan(supabase, pekerjaanId, pk.tipe));

    if (pk.penawaran_id) {
      const [pn, pb, iv] = await Promise.all([
        supabase.from("penawaran").select("*").eq("id", pk.penawaran_id).maybeSingle(),
        supabase.from("pembayaran_penawaran").select("*").eq("penawaran_id", pk.penawaran_id),
        supabase
          .from("invoice_penawaran")
          .select("*")
          .eq("penawaran_id", pk.penawaran_id),
      ]);
      if (pn.data) {
        setPenawaranFinance({
          penawaran: pn.data,
          pembayaran: pb.data ?? [],
          invoices: (iv.data ?? []) as InvoicePenawaran[],
        });
      } else {
        setPenawaranFinance(null);
      }
    } else {
      setPenawaranFinance(null);
    }

    setError(null);
  }, [supabase, pekerjaanId]);

  useEffect(() => {
    load();
    const ch = supabase
      .channel(`workflow-${pekerjaanId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "pekerjaan" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "pengerjaan_jasa" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "gambar_kerja" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "perakitan" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "pemasangan" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "finishing" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "pembayaran_penawaran" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "invoice_penawaran" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "penawaran" }, load)
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [supabase, pekerjaanId, load]);

  async function updateStatus(
    table: StageTable,
    stageKey: keyof PekerjaanStages,
    id: string,
    status: StatusTahap,
  ) {
    if (!pekerjaan) return;

    const current = stages[stageKey]?.status;
    if (!current || current === status) return;

    const { error: err } = await updateStageStatus(supabase, table, id, status);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  }

  async function updatePerakitanTipeDanStatus(id: string, tipe: TipePerakitan, status: StatusTahap) {
    const currentTipe = tipePerakitanAtauWorkshop(stages.perakitan?.tipe);
    const currentStatus = stages.perakitan?.status;
    if (!currentStatus) return;
    if (currentTipe === tipe && currentStatus === status) return;

    setStages((prev) =>
      prev.perakitan
        ? { ...prev, perakitan: { ...prev.perakitan, tipe, status } }
        : prev,
    );

    const { error: err } = await updateStageStatus(supabase, "perakitan", id, status);
    if (err) {
      setStages((prev) =>
        prev.perakitan
          ? { ...prev, perakitan: { ...prev.perakitan, tipe: currentTipe, status: currentStatus } }
          : prev,
      );
      setError(err.message);
      return;
    }

    if (currentTipe !== tipe) {
      const { error: tipeErr } = await supabase.from("perakitan").update({ tipe }).eq("id", id);
      if (tipeErr) {
        setError(tipeErr.message);
        await load();
        return;
      }
    }

    setError(null);
  }

  async function updateKetersediaanBahan(value: KetersediaanBahan) {
    if (!pekerjaan || pekerjaan.ketersediaan_bahan === value) return;

    setPekerjaan({ ...pekerjaan, ketersediaan_bahan: value });
    setLocalKetersediaanBahan(pekerjaanId, value);

    const { error: err } = await supabase
      .from("pekerjaan")
      .update({ ketersediaan_bahan: value })
      .eq("id", pekerjaanId);

    if (err) {
      if (isMissingColumnError(err.message) || isOpsiLockError(err.message)) {
        setError(null);
        return;
      }
      setPekerjaan({ ...pekerjaan, ketersediaan_bahan: pekerjaan.ketersediaan_bahan });
      setLocalKetersediaanBahan(pekerjaanId, pekerjaan.ketersediaan_bahan);
      setError(`Ketersediaan bahan: ${err.message}`);
      return;
    }

    setError(null);
  }

  async function updateCatDasarBahan(value: OpsiCatDasarBahan) {
    if (!pekerjaan) return;
    const current = catDasarAtauBelum(pekerjaan.cat_dasar_bahan);
    if (current === value) return;

    setPekerjaan({ ...pekerjaan, cat_dasar_bahan: value });
    setLocalCatDasarBahan(pekerjaanId, value);

    const { error: err } = await supabase
      .from("pekerjaan")
      .update({ cat_dasar_bahan: value })
      .eq("id", pekerjaanId);

    if (err) {
      if (isMissingColumnError(err.message) || isOpsiLockError(err.message)) {
        setError(null);
        return;
      }
      setPekerjaan({ ...pekerjaan, cat_dasar_bahan: current });
      setLocalCatDasarBahan(pekerjaanId, current);
      setError(`Cat dasar bahan: ${err.message}`);
      return;
    }

    setError(null);
  }

  async function updateOpsiDownpayment(value: OpsiDownpayment) {
    if (!pekerjaan) return;
    const current = downpaymentAtauTidak(pekerjaan.opsi_downpayment);
    if (current === value) return;

    setPekerjaan({ ...pekerjaan, opsi_downpayment: value });

    const { error: err } = await supabase
      .from("pekerjaan")
      .update({ opsi_downpayment: value })
      .eq("id", pekerjaanId);

    if (err) {
      if (isMissingColumnError(err.message)) {
        setLocalOpsiDownpayment(pekerjaanId, value);
        setPekerjaan((prev) => (prev ? { ...prev, opsi_downpayment: value } : prev));
        setError(null);
        return;
      }
      setPekerjaan((prev) => (prev ? { ...prev, opsi_downpayment: current } : prev));
      setError(`Downpayment: ${err.message}`);
      return;
    }

    setError(null);
  }

  async function updatePelunasanPembayaran(value: PelunasanPembayaran) {
    if (!pekerjaan) return;
    const current = pelunasanAtauBelum(pekerjaan.pelunasan_pembayaran);
    if (current === value) return;

    setPekerjaan({ ...pekerjaan, pelunasan_pembayaran: value });
    setLocalPelunasan(pekerjaanId, value);

    const { error: err } = await supabase
      .from("pekerjaan")
      .update({ pelunasan_pembayaran: value })
      .eq("id", pekerjaanId);

    if (err) {
      if (isMissingColumnError(err.message) || isOpsiLockError(err.message)) {
        setError(null);
        return;
      }
      setPekerjaan({ ...pekerjaan, pelunasan_pembayaran: current });
      setLocalPelunasan(pekerjaanId, current);
      setError(`Pelunasan: ${err.message}`);
      return;
    }

    setError(null);
  }

  async function updateInvoice(value: OpsiInvoice) {
    if (!pekerjaan) return;
    const current = invoiceAtauBelum(pekerjaan.invoice);
    if (current === value) return;

    setPekerjaan({ ...pekerjaan, invoice: value });

    const { error: err } = await supabase
      .from("pekerjaan")
      .update({ invoice: value })
      .eq("id", pekerjaanId);

    if (err) {
      if (isMissingColumnError(err.message)) {
        setLocalInvoice(pekerjaanId, value);
        setError(null);
        return;
      }
      setPekerjaan({ ...pekerjaan, invoice: current });
      setError(`Invoice: ${err.message}`);
      return;
    }

    setError(null);
  }

  if (!pekerjaan) {
    return <p className="text-sm text-black">Memuat workflow...</p>;
  }

  const ringkasan = penawaranFinance
    ? ringkasanKeuanganPenawaran(penawaranFinance.penawaran, penawaranFinance.pembayaran)
    : null;
  const usePenawaranKeuangan = Boolean(pekerjaan.penawaran_id && penawaranFinance);
  const pelunasan = usePenawaranKeuangan
    ? opsiPelunasanDariRingkasan(ringkasan)
    : pelunasanAtauBelum(pekerjaan.pelunasan_pembayaran);
  const invoice = usePenawaranKeuangan
    ? opsiInvoiceDariDokumen(penawaranFinance!.invoices)
    : invoiceAtauBelum(pekerjaan.invoice);
  const opsiDownpayment = usePenawaranKeuangan
    ? opsiDownpaymentDariRingkasan(ringkasan)
    : downpaymentAtauTidak(pekerjaan.opsi_downpayment);

  const persentase = hitungPersentaseItemPekerjaan({
    tipe: pekerjaan.tipe,
    pelunasanPembayaran: pelunasan,
    invoice,
    ketersediaanBahan: pekerjaan.ketersediaan_bahan,
    catDasarBahan: catDasarAtauBelum(pekerjaan.cat_dasar_bahan),
    pengerjaanJasa: stages.pengerjaanJasa?.status,
    gambarKerja: stages.gambarKerja?.status,
    perakitan: stages.perakitan?.status,
    pemasangan: stages.pemasangan?.status,
    finishing: stages.finishing?.status,
  });

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border bg-white p-6 text-black shadow-sm">
        <ProgressBar value={persentase} label="Progress Pekerjaan" />
      </section>

      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-black">
          {error}
        </p>
      ) : null}

      {usePenawaranKeuangan ? (
        <section className="rounded-2xl border bg-white p-6 text-black shadow-sm">
          <h3 className="font-semibold text-black">Keuangan penawaran</h3>
          <p className="mt-1 text-sm text-black">
            DP: <strong>{opsiDownpayment === "ada" ? "Ada" : "Tidak"}</strong> · Invoice:{" "}
            <strong>{invoice === "sudah" ? "Sudah" : "Belum"}</strong> · Pelunasan:{" "}
            <strong>{pelunasan === "sudah" ? "Sudah" : "Belum"}</strong>
          </p>
          <Link
            href={`/modal/proyek/${pekerjaan.lokasi_id}`}
            className="mt-3 inline-block text-sm text-black underline"
          >
            Kelola DP / invoice / pelunasan di Modal →
          </Link>
        </section>
      ) : (
        <section className="rounded-2xl border bg-white p-6 text-black shadow-sm">
          <h3 className="font-semibold text-black">Downpayment</h3>
          <p className="mt-1 text-sm text-black">
            Tidak mempengaruhi progress · bisa diubah kapan saja
          </p>
          <div className="mt-4">
            <DownpaymentPicker
              value={opsiDownpayment}
              onChange={updateOpsiDownpayment}
            />
          </div>
        </section>
      )}

      {pekerjaan.tipe === "jasa" && stages.pengerjaanJasa ? (
        <StageCard
          title="Pengerjaan Jasa"
          status={stages.pengerjaanJasa.status}
          onChange={(status) =>
            updateStatus("pengerjaan_jasa", "pengerjaanJasa", stages.pengerjaanJasa!.id, status)
          }
        />
      ) : null}

      {pekerjaan.tipe === "jasa_bahan" ? (
        <>
          <section className="rounded-2xl border bg-white p-6 text-black shadow-sm">
            <h3 className="font-semibold text-black">Ketersediaan Bahan</h3>
            <p className="mt-1 text-sm text-black">
              +{BOBOT_JASA_BAHAN_ITEM.ketersediaan_bahan}% progress saat Sudah
            </p>
            <div className="mt-4">
              <KetersediaanBahanPicker
                value={pekerjaan.ketersediaan_bahan}
                onChange={updateKetersediaanBahan}
              />
            </div>
          </section>

          <section className="rounded-2xl border bg-white p-6 text-black shadow-sm">
            <h3 className="font-semibold text-black">Cat Dasar Bahan</h3>
            <p className="mt-1 text-sm text-black">
              +{BOBOT_JASA_BAHAN_ITEM.cat_dasar_bahan}% progress saat Sudah
            </p>
            <div className="mt-4">
              <CatDasarBahanPicker
                value={catDasarAtauBelum(pekerjaan.cat_dasar_bahan)}
                onChange={updateCatDasarBahan}
              />
            </div>
          </section>

          {stages.gambarKerja ? (
            <section className="rounded-2xl border bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-black">Gambar Kerja</h3>
                  <p className="mt-0.5 text-sm text-black">
                    Status mengikuti antrian{" "}
                    <Link href="/gambar-drafter" className="underline">
                      Gambar Drafter
                    </Link>
                    . Ubah di sana.
                  </p>
                </div>
                <StatusBadge
                  status={stages.gambarKerja.status}
                  variant="tahap"
                />
              </div>
            </section>
          ) : null}

          {stages.perakitan ? (
            <section className="rounded-2xl border bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-black">Perakitan</h3>
                  <p className="mt-0.5 text-sm text-black">
                    Pilih salah satu: Lokasi atau Workshop
                  </p>
                </div>
                <StatusBadge status={stages.perakitan.status} variant="tahap" />
              </div>
              <div className="mt-4">
                <PerakitanTipePicker
                  tipe={tipePerakitanAtauWorkshop(stages.perakitan.tipe)}
                  status={stages.perakitan.status}
                  onChange={(tipe, status) =>
                    updatePerakitanTipeDanStatus(stages.perakitan!.id, tipe, status)
                  }
                />
              </div>
            </section>
          ) : null}

          {stages.pemasangan ? (
            <StageCard
              title="Pemasangan"
              status={stages.pemasangan.status}
              onChange={(status) =>
                updateStatus("pemasangan", "pemasangan", stages.pemasangan!.id, status)
              }
            />
          ) : null}

          {stages.finishing ? (
            <StageCard
              title="Finishing"
              status={stages.finishing.status}
              onChange={(status) =>
                updateStatus("finishing", "finishing", stages.finishing!.id, status)
              }
            />
          ) : null}
        </>
      ) : null}

      {usePenawaranKeuangan ? null : (
        <>
          <section className="rounded-2xl border bg-white p-6 text-black shadow-sm">
            <h3 className="font-semibold text-black">Invoice</h3>
            <p className="mt-1 text-sm text-black">
              +
              {pekerjaan.tipe === "jasa" ? BOBOT_JASA_ITEM.invoice : BOBOT_JASA_BAHAN_ITEM.invoice}%
              progress saat Sudah
            </p>
            <div className="mt-4">
              <InvoicePicker value={invoice} onChange={updateInvoice} />
            </div>
          </section>

          <section className="rounded-2xl border bg-white p-6 text-black shadow-sm">
            <h3 className="font-semibold text-black">Pelunasan Pembayaran</h3>
            <p className="mt-1 text-sm text-black">
              +
              {pekerjaan.tipe === "jasa"
                ? BOBOT_JASA_ITEM.pelunasan
                : BOBOT_JASA_BAHAN_ITEM.pelunasan}
              % progress saat Sudah
            </p>
            <div className="mt-4">
              <PelunasanPembayaranPicker value={pelunasan} onChange={updatePelunasanPembayaran} />
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function StageCard({
  title,
  subtitle,
  status,
  onChange,
  extra,
}: {
  title: string;
  subtitle?: string;
  status: StatusTahap;
  onChange: (status: StatusTahap) => void;
  extra?: ReactNode;
}) {
  return (
    <section className="rounded-2xl border bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-black">{title}</h3>
          {subtitle ? <p className="mt-0.5 text-sm text-black">{subtitle}</p> : null}
        </div>
        <StatusBadge status={status} variant="tahap" />
      </div>
      <div className="mt-4">
        <StageStatusPicker value={status} onChange={onChange} />
      </div>
      {extra}
    </section>
  );
}
