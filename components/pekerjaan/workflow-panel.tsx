"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { CatDasarBahanPicker } from "@/components/pekerjaan/cat-dasar-bahan-picker";
import { DownpaymentPicker } from "@/components/pekerjaan/downpayment-picker";
import { InvoicePicker } from "@/components/pekerjaan/invoice-picker";
import { KetersediaanBahanPicker } from "@/components/pekerjaan/ketersediaan-bahan-picker";
import { PelunasanPembayaranPicker } from "@/components/pekerjaan/pelunasan-pembayaran-picker";
import { StageStatusPicker } from "@/components/pekerjaan/stage-status-picker";
import { ProgressBar } from "@/components/ui/progress-bar";
import { StatusBadge } from "@/components/ui/status-badge";
import type { Pekerjaan } from "@/lib/database.types";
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
  catDasarAtauBelum,
  downpaymentAtauTidak,
  hitungPersentaseItemPekerjaan,
  invoiceAtauBelum,
  labelTipePerakitan,
  pelunasanAtauBelum,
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
  const [perakitanTipe, setPerakitanTipe] = useState<TipePerakitan>("workshop");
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

    if (pk.tipe === "jasa_bahan") {
      const { data: pr } = await supabase
        .from("perakitan")
        .select("tipe")
        .eq("pekerjaan_id", pekerjaanId)
        .maybeSingle();
      if (pr?.tipe) setPerakitanTipe(pr.tipe);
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

  async function updatePerakitanTipe(id: string, tipe: TipePerakitan) {
    const { error: err } = await supabase.from("perakitan").update({ tipe }).eq("id", id);
    if (err) setError(err.message);
    else await load();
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

  const pelunasan = pelunasanAtauBelum(pekerjaan.pelunasan_pembayaran);
  const invoice = invoiceAtauBelum(pekerjaan.invoice);
  const opsiDownpayment = downpaymentAtauTidak(pekerjaan.opsi_downpayment);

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
            <StageCard
              title="Gambar Kerja"
              status={stages.gambarKerja.status}
              onChange={(status) =>
                updateStatus("gambar_kerja", "gambarKerja", stages.gambarKerja!.id, status)
              }
            />
          ) : null}

          {stages.perakitan ? (
            <StageCard
              title="Perakitan"
              subtitle={labelTipePerakitan(perakitanTipe)}
              status={stages.perakitan.status}
              onChange={(status) =>
                updateStatus("perakitan", "perakitan", stages.perakitan!.id, status)
              }
              extra={
                <label className="mt-3 block text-sm font-medium text-black">
                  Lokasi perakitan
                  <select
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-black sm:w-auto"
                    value={perakitanTipe}
                    onChange={(e) =>
                      updatePerakitanTipe(stages.perakitan!.id, e.target.value as TipePerakitan)
                    }
                  >
                    <option value="lokasi">Di Lokasi</option>
                    <option value="workshop">Di Workshop</option>
                  </select>
                </label>
              }
            />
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
