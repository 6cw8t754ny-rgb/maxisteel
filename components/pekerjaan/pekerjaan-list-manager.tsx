"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { DownpaymentPicker } from "@/components/pekerjaan/downpayment-picker";
import { KetersediaanBahanPicker } from "@/components/pekerjaan/ketersediaan-bahan-picker";
import { PelunasanPembayaranPicker } from "@/components/pekerjaan/pelunasan-pembayaran-picker";
import { StageStatusPicker } from "@/components/pekerjaan/stage-status-picker";
import { ProgressBar } from "@/components/ui/progress-bar";
import { StatusBadge } from "@/components/ui/status-badge";
import { useProtectedAction } from "@/hooks/use-protected-action";
import type { Pekerjaan } from "@/lib/database.types";
import {
  loadStagesForPekerjaan,
  pesanBlokirUbahTahap,
  statusBolehDipilih,
  tahapStageBolehDiubah,
  type PekerjaanStages,
  type StageTable,
  updateStageStatus,
} from "@/lib/pekerjaan-stages";
import {
  isMissingColumnError,
  mergePekerjaanOpsi,
  setLocalKetersediaanBahan,
  setLocalOpsiDownpayment,
  setLocalPelunasan,
} from "@/lib/pekerjaan-opsi-store";
import { hitungPersentaseItemPekerjaan, downpaymentAtauTidak, ketersediaanBolehDipilih, labelTipePekerjaan, pelunasanAtauBelum, pelunasanBolehDipilih, pesanBlokirPelunasan, type KetersediaanBahan, type OpsiDownpayment, type PelunasanPembayaran, type StatusTahap, type TipePekerjaan } from "@/lib/workflow";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = {
  lokasiId: string;
  alamatProyek: string;
  kontraktorNama: string;
  kontraktorId: string;
};

const emptyForm = { nama: "", tipe: "jasa" as TipePekerjaan };

const JASA_BAHAN_LABELS: { key: keyof PekerjaanStages; label: string; table: StageTable }[] = [
  { key: "gambarKerja", label: "Gambar Kerja", table: "gambar_kerja" },
  { key: "perakitan", label: "Perakitan", table: "perakitan" },
  { key: "pemasangan", label: "Pemasangan", table: "pemasangan" },
  { key: "finishing", label: "Finishing", table: "finishing" },
];

export function PekerjaanListManager({
  lokasiId,
  alamatProyek,
  kontraktorNama,
  kontraktorId,
}: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const runProtected = useProtectedAction();
  const [pekerjaan, setPekerjaan] = useState<Pekerjaan[]>([]);
  const [stagesByPekerjaan, setStagesByPekerjaan] = useState<Record<string, PekerjaanStages>>({});
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: err } = await supabase
      .from("pekerjaan")
      .select("*")
      .eq("lokasi_id", lokasiId)
      .order("created_at", { ascending: true });

    if (err) {
      setError(err.message);
      return;
    }

    const list = (data ?? []).map(mergePekerjaanOpsi);
    setError(null);
    setPekerjaan(list);

    const stageEntries = await Promise.all(
      list.map(async (item) => [
        item.id,
        await loadStagesForPekerjaan(supabase, item.id, item.tipe),
      ] as const),
    );
    setStagesByPekerjaan(Object.fromEntries(stageEntries));
  }, [supabase, lokasiId]);

  useEffect(() => {
    load().finally(() => setLoading(false));
    const ch = supabase
      .channel(`pekerjaan-list-${lokasiId}`)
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
  }, [supabase, lokasiId, load]);

  async function ensureDownpayment() {
    const { data: existing } = await supabase
      .from("downpayment")
      .select("id")
      .eq("lokasi_id", lokasiId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (existing) return existing.id;

    const { data: created, error: err } = await supabase
      .from("downpayment")
      .insert({
        lokasi_id: lokasiId,
        jumlah: 0,
        jumlah_target: 0,
        keterangan: "Downpayment default proyek",
      })
      .select("id")
      .single();

    if (err) throw new Error(err.message);
    return created.id;
  }

  async function updateStageStatusForItem(
    item: Pekerjaan,
    stageKey: keyof PekerjaanStages,
    table: StageTable,
    stageId: string,
    status: StatusTahap,
  ) {
    const stages = stagesByPekerjaan[item.id] ?? {};
    const current = stages[stageKey]?.status;
    if (
      !current ||
      !tahapStageBolehDiubah(item.tipe, item.tahap_saat_ini, stageKey, stages) ||
      !statusBolehDipilih(current, status)
    ) {
      return;
    }

    const { error: err } = await updateStageStatus(supabase, table, stageId, status);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  }

  async function updateKetersediaanBahan(item: Pekerjaan, value: KetersediaanBahan) {
    if (!ketersediaanBolehDipilih(item.ketersediaan_bahan, value)) return;

    setPekerjaan((prev) =>
      prev.map((p) => (p.id === item.id ? { ...p, ketersediaan_bahan: value } : p)),
    );

    const { error: err } = await supabase
      .from("pekerjaan")
      .update({ ketersediaan_bahan: value })
      .eq("id", item.id);

    if (err) {
      if (isMissingColumnError(err.message)) {
        setLocalKetersediaanBahan(item.id, value);
        setError(null);
        return;
      }
      setPekerjaan((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, ketersediaan_bahan: item.ketersediaan_bahan } : p)),
      );
      setError(`Ketersediaan bahan: ${err.message}`);
      return;
    }

    setError(null);
  }

  async function updateOpsiDownpayment(item: Pekerjaan, value: OpsiDownpayment) {
    const current = downpaymentAtauTidak(item.opsi_downpayment);
    if (current === value) return;

    setPekerjaan((prev) =>
      prev.map((p) => (p.id === item.id ? { ...p, opsi_downpayment: value } : p)),
    );
    setSuccess(null);

    const { error: err } = await supabase
      .from("pekerjaan")
      .update({ opsi_downpayment: value })
      .eq("id", item.id);

    if (err) {
      if (isMissingColumnError(err.message)) {
        setLocalOpsiDownpayment(item.id, value);
        setError(null);
        return;
      }
      setPekerjaan((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, opsi_downpayment: current } : p)),
      );
      setError(`Downpayment: ${err.message}`);
      return;
    }

    setError(null);
  }

  async function updatePelunasanPembayaran(item: Pekerjaan, value: PelunasanPembayaran) {
    const current = pelunasanAtauBelum(item.pelunasan_pembayaran);
    if (!pelunasanBolehDipilih(current, value)) return;

    setPekerjaan((prev) =>
      prev.map((p) => (p.id === item.id ? { ...p, pelunasan_pembayaran: value } : p)),
    );
    setSuccess(null);

    const { error: err } = await supabase
      .from("pekerjaan")
      .update({ pelunasan_pembayaran: value })
      .eq("id", item.id);

    if (err) {
      if (isMissingColumnError(err.message)) {
        setLocalPelunasan(item.id, value);
        setError(null);
        return;
      }
      setPekerjaan((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, pelunasan_pembayaran: current } : p)),
      );
      setError(`Pelunasan: ${err.message}`);
      return;
    }

    setError(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const nama = form.nama.trim();
    if (!nama) return;

    try {
      const downpaymentId = await ensureDownpayment();
      const { data: created, error: insertError } = await supabase
        .from("pekerjaan")
        .insert({
          lokasi_id: lokasiId,
          downpayment_id: downpaymentId,
          nama,
          tipe: form.tipe,
          opsi_downpayment: "tidak",
          pelunasan_pembayaran: "belum",
          ...(form.tipe === "jasa_bahan" ? { ketersediaan_bahan: "belum" as const } : {}),
        })
        .select("id")
        .single();

      if (insertError) {
        const { data: fallback, error: fallbackError } = await supabase
          .from("pekerjaan")
          .insert({
            lokasi_id: lokasiId,
            downpayment_id: downpaymentId,
            nama,
            tipe: form.tipe,
          })
          .select("id")
          .single();

        if (fallbackError) {
          setSuccess(null);
          setError(fallbackError.message);
          return;
        }

        if (fallback?.id) {
          setLocalOpsiDownpayment(fallback.id, "tidak");
          setLocalPelunasan(fallback.id, "belum");
          if (form.tipe === "jasa_bahan") setLocalKetersediaanBahan(fallback.id, "belum");
        }
      } else if (created?.id) {
        setLocalOpsiDownpayment(created.id, "tidak");
        setLocalPelunasan(created.id, "belum");
        if (form.tipe === "jasa_bahan") setLocalKetersediaanBahan(created.id, "belum");
      }

      setError(null);
      setSuccess("Pekerjaan ditambahkan ke list.");
      setForm(emptyForm);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan pekerjaan.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-slate-50 px-5 py-4">
        <p className="text-sm text-black">Kontraktor · {kontraktorNama}</p>
        <p className="mt-1 text-lg font-semibold text-black">{alamatProyek}</p>
        <p className="mt-1 text-sm text-black">
          Kelola list pekerjaan untuk proyek ini.
        </p>
      </div>

      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-black">
          {error}
        </p>
      ) : null}
      {success ? (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-black">
          {success}
        </p>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 text-black shadow-sm">
          <h2 className="font-semibold text-black">Tambah Pekerjaan</h2>
          <form className="mt-4 space-y-3 text-black" onSubmit={submit}>
            {error ? (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-black">
                {error}
              </p>
            ) : null}
            {success ? (
              <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-black">
                {success}
              </p>
            ) : null}
            <label className="block text-sm font-medium text-black">
              Nama Pekerjaan
              <input
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-black"
                value={form.nama}
                placeholder="Pagar besi, kanopi, railing..."
                onChange={(e) => setForm({ ...form, nama: e.target.value })}
              />
            </label>
            <label className="block text-sm font-medium text-black">
              Tipe
              <select
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-black"
                value={form.tipe}
                onChange={(e) =>
                  setForm({ ...form, tipe: e.target.value as TipePekerjaan })
                }
              >
                <option value="jasa">Jasa</option>
                <option value="jasa_bahan">Jasa + Bahan</option>
              </select>
            </label>
            <div className="pt-1">
              <button type="submit" className="rounded-xl bg-slate-200 px-4 py-2 text-sm text-black border border-slate-900">
                Tambah ke List
              </button>
            </div>
          </form>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white text-black shadow-sm">
          <div className="border-b border-slate-200 px-6 py-4">
            <h2 className="font-semibold text-black">List Pekerjaan ({pekerjaan.length})</h2>
            <p className="text-sm text-black">Kelola status tahap langsung dari list</p>
          </div>
          <div className="p-6">
            {loading ? (
              <p className="text-sm text-black">Memuat...</p>
            ) : pekerjaan.length === 0 ? (
              <p className="text-sm text-black">
                Belum ada pekerjaan. Tambahkan item pertama di form sebelah kiri.
              </p>
            ) : (
              <ul className="space-y-4">
                {pekerjaan.map((item, index) => {
                  const stages = stagesByPekerjaan[item.id] ?? {};
                  const pelunasan = pelunasanAtauBelum(item.pelunasan_pembayaran);
                  const opsiDownpayment = downpaymentAtauTidak(item.opsi_downpayment);
                  const persentase = hitungPersentaseItemPekerjaan({
                    tipe: item.tipe,
                    pelunasanPembayaran: pelunasan,
                    ketersediaanBahan: item.ketersediaan_bahan,
                    pengerjaanJasa: stages.pengerjaanJasa?.status,
                    gambarKerja: stages.gambarKerja?.status,
                    perakitan: stages.perakitan?.status,
                    pemasangan: stages.pemasangan?.status,
                    finishing: stages.finishing?.status,
                  });
                  const pesanPelunasan = pesanBlokirPelunasan(pelunasan);
                  return (
                    <li key={item.id} className="rounded-xl border p-4">
                      <div>
                        <p className="text-xs font-medium uppercase tracking-wide text-black">
                          #{index + 1}
                        </p>
                        <p className="mt-1 text-lg font-semibold text-black">{item.nama}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <StatusBadge status={labelTipePekerjaan(item.tipe)} />
                        </div>
                        <div className="mt-3">
                          <ProgressBar value={persentase} label="Progress" compact />
                        </div>
                      </div>

                      <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <p className="text-sm font-medium text-black">Downpayment</p>
                            <p className="text-xs text-black">
                              Tidak mempengaruhi progress · bisa diubah kapan saja
                            </p>
                          </div>
                          <DownpaymentPicker
                            compact
                            value={opsiDownpayment}
                            onChange={(value) =>
                              runProtected(() => updateOpsiDownpayment(item, value))
                            }
                          />
                        </div>

                        {item.tipe === "jasa_bahan" ? (
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <p className="text-sm font-medium text-black">Ketersediaan Bahan</p>
                              {item.ketersediaan_bahan === "sudah" ? (
                                <p className="text-xs text-black">Sudah dan tidak dapat diubah.</p>
                              ) : null}
                            </div>
                            <KetersediaanBahanPicker
                              compact
                              value={item.ketersediaan_bahan}
                              onChange={(value) =>
                                runProtected(() => updateKetersediaanBahan(item, value))
                              }
                            />
                          </div>
                        ) : null}

                        {item.tipe === "jasa" && stages.pengerjaanJasa ? (
                          <StageRow
                            label="Pengerjaan Jasa"
                            status={stages.pengerjaanJasa.status}
                            onChange={(status) =>
                              runProtected(() =>
                                updateStageStatusForItem(
                                  item,
                                  "pengerjaanJasa",
                                  "pengerjaan_jasa",
                                  stages.pengerjaanJasa!.id,
                                  status,
                                ),
                              )
                            }
                          />
                        ) : null}

                        {item.tipe === "jasa_bahan"
                          ? JASA_BAHAN_LABELS.map(({ key, label, table }) => {
                              const stage = stages[key];
                              if (!stage) return null;
                              const bolehDiubah = tahapStageBolehDiubah(
                                item.tipe,
                                item.tahap_saat_ini,
                                key,
                                stages,
                              );
                              const pesanBlokir = pesanBlokirUbahTahap(
                                item.tipe,
                                item.tahap_saat_ini,
                                key,
                                stages,
                              );
                              return (
                                <StageRow
                                  key={key}
                                  label={label}
                                  status={stage.status}
                                  disabled={!bolehDiubah}
                                  hint={pesanBlokir}
                                  onChange={(status) =>
                                    runProtected(() =>
                                      updateStageStatusForItem(item, key, table, stage.id, status),
                                    )
                                  }
                                />
                              );
                            })
                          : null}

                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <p className="text-sm font-medium text-black">Pelunasan Pembayaran</p>
                            {pesanPelunasan ? (
                              <p className="text-xs text-black">{pesanPelunasan}</p>
                            ) : null}
                          </div>
                          <PelunasanPembayaranPicker
                            compact
                            value={pelunasan}
                            onChange={(value) =>
                              runProtected(() => updatePelunasanPembayaran(item, value))
                            }
                          />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>

      <Link
        href={`/kontraktor/${kontraktorId}`}
        className="inline-block text-sm text-black hover:underline"
      >
        ← Kembali ke alamat proyek kontraktor
      </Link>
    </div>
  );
}

function StageRow({
  label,
  status,
  onChange,
  disabled = false,
  hint,
}: {
  label: string;
  status: StatusTahap;
  onChange: (status: StatusTahap) => void;
  disabled?: boolean;
  hint?: string | null;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className={`text-sm font-medium ${disabled ? "text-black" : "text-black"}`}>
          {label}
        </p>
        {hint ? <p className="text-xs text-black">{hint}</p> : null}
      </div>
      <StageStatusPicker value={status} onChange={onChange} compact disabled={disabled} />
    </div>
  );
}
