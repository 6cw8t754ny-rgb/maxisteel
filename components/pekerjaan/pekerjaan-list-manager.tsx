"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { CatDasarBahanPicker } from "@/components/pekerjaan/cat-dasar-bahan-picker";
import { DownpaymentPicker } from "@/components/pekerjaan/downpayment-picker";
import { InvoicePicker } from "@/components/pekerjaan/invoice-picker";
import { KetersediaanBahanPicker } from "@/components/pekerjaan/ketersediaan-bahan-picker";
import { ModalPekerjaanPanel } from "@/components/pekerjaan/modal-pekerjaan-panel";
import { PelunasanPembayaranPicker } from "@/components/pekerjaan/pelunasan-pembayaran-picker";
import { PerakitanTipePicker } from "@/components/pekerjaan/perakitan-tipe-picker";
import { StageStatusPicker } from "@/components/pekerjaan/stage-status-picker";
import { OwnerModalLink } from "@/components/edit-auth/owner-modal-link";
import { MoneyInput } from "@/components/ui/money-input";
import { ProgressBar } from "@/components/ui/progress-bar";
import { StatusBadge } from "@/components/ui/status-badge";
import { useProtectedAction } from "@/hooks/use-protected-action";
import type {
  BiayaBahanPekerjaan,
  Database,
  InvoicePenawaran,
  OngkosTukangPekerjaan,
  Pekerjaan,
  PembayaranPenawaran,
  Penawaran,
} from "@/lib/database.types";
import { formatCurrency, formatQty, parseNumberId, parseQty } from "@/lib/format";
import {
  groupByPekerjaanId,
  hitungModalItem,
  sumModalAktual,
  sumModalEstimasi,
} from "@/lib/modal";
import {
  loadStagesForPekerjaan,
  pesanBlokirUbahTahap,
  tahapStageBolehDiubah,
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
  hitungPersentaseItemPekerjaan,
  catDasarAtauBelum,
  downpaymentAtauTidak,
  invoiceAtauBelum,
  labelTipePekerjaan,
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
  type TipePekerjaan,
  type TipePerakitan,
} from "@/lib/workflow";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

type Props = {
  lokasiId: string;
  alamatProyek: string;
  kontraktorNama: string;
  kontraktorId: string;
  /** Jika diisi, list & create hanya untuk penawaran ini. */
  penawaranId?: string;
  /** Sembunyikan header proyek (dipakai di detail penawaran). */
  embedded?: boolean;
  /**
   * - `produksi`: progress tahap (tanpa harga jual / modal); bisa edit nama & tipe item
   * - `penawaran`: tambah item + edit nama/tipe + harga jual (tanpa modal)
   * - `modal`: edit modal bahan & ongkos saja (halaman pemilik)
   * - `full`: semua (legacy)
   */
  variant?: "produksi" | "penawaran" | "modal" | "full";
  initialPekerjaan?: Pekerjaan[];
  initialStagesByPekerjaan?: Record<string, PekerjaanStages>;
  initialPenawaranFinance?: {
    penawaran: Penawaran;
    pembayaran: PembayaranPenawaran[];
    invoices?: InvoicePenawaran[];
    invoice?: InvoicePenawaran | null;
  } | null;
  /** Progress rata-rata yang sama dengan bar di tiap item list. */
  onProgressChange?: (info: { percent: number; count: number }) => void;
  /** Total modal aktual / estimasi semua item di list. */
  onModalChange?: (info: { modalAktual: number; modalEstimasi: number }) => void;
  /** Dipanggil setelah harga jual berubah (nilai_total penawaran ikut sync di DB). */
  onHargaJualChange?: () => void;
};

const emptyForm = {
  nama: "",
  tipe: "jasa" as TipePekerjaan,
  ukuran: "",
  qty: "1",
  harga_jual: "",
};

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
  penawaranId,
  embedded = false,
  variant = "full",
  initialPekerjaan = [],
  initialStagesByPekerjaan = {},
  initialPenawaranFinance = null,
  onProgressChange,
  onModalChange,
  onHargaJualChange,
}: Props) {
  const canCreate = variant === "penawaran" || variant === "full";
  const canEditWorkflow = variant === "produksi" || variant === "full";
  const canEditHarga = variant === "penawaran" || variant === "full";
  const canEditModal = variant === "modal" || variant === "full";
  /** Nama & tipe (Jasa / Jasa+Bahan) — untuk koreksi salah input. */
  const canEditItem =
    variant === "penawaran" || variant === "produksi" || variant === "full";
  const showHarga = variant === "penawaran" || variant === "full";
  const showModal = variant === "modal" || variant === "full";
  /** Di halaman Modal: hanya panel Modal (bahan & ongkos) + Kelola. */
  const modalOnly = variant === "modal";
  const workflowReadOnly = !canEditWorkflow;
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const runProtected = useProtectedAction();
  const [pekerjaan, setPekerjaan] = useState<Pekerjaan[]>(initialPekerjaan);
  const [stagesByPekerjaan, setStagesByPekerjaan] =
    useState<Record<string, PekerjaanStages>>(initialStagesByPekerjaan);
  const [bahanByPekerjaan, setBahanByPekerjaan] = useState<
    Record<string, BiayaBahanPekerjaan[]>
  >({});
  const [ongkosByPekerjaan, setOngkosByPekerjaan] = useState<
    Record<string, OngkosTukangPekerjaan[]>
  >({});
  const [penawaranFinance, setPenawaranFinance] = useState<{
    penawaran: Penawaran;
    pembayaran: PembayaranPenawaran[];
    invoices: InvoicePenawaran[];
  } | null>(() =>
    initialPenawaranFinance
      ? {
          penawaran: initialPenawaranFinance.penawaran,
          pembayaran: initialPenawaranFinance.pembayaran,
          invoices:
            initialPenawaranFinance.invoices ??
            (initialPenawaranFinance.invoice
              ? [initialPenawaranFinance.invoice]
              : []),
        }
      : null,
  );
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{
    nama: string;
    tipe: TipePekerjaan;
    ukuran: string;
  }>({ nama: "", tipe: "jasa", ukuran: "" });
  const [loading, setLoading] = useState(initialPekerjaan.length === 0);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      let query = supabase
        .from("pekerjaan")
        .select("*")
        .eq("lokasi_id", lokasiId)
        .order("created_at", { ascending: true });

      if (penawaranId) {
        query = query.eq("penawaran_id", penawaranId);
      }

      const { data, error: err } = await query;

      if (err) {
        setError(err.message);
        return;
      }

      const list = (data ?? []).map(mergePekerjaanOpsi);
      setError(null);
      setPekerjaan(list);

      if (penawaranId) {
        const [pn, pb, iv] = await Promise.all([
          supabase.from("penawaran").select("*").eq("id", penawaranId).maybeSingle(),
          supabase.from("pembayaran_penawaran").select("*").eq("penawaran_id", penawaranId),
          supabase.from("invoice_penawaran").select("*").eq("penawaran_id", penawaranId),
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

      const stageEntries = await Promise.all(
        list.map(async (item) => [
          item.id,
          await loadStagesForPekerjaan(supabase, item.id, item.tipe),
        ] as const),
      );
      setStagesByPekerjaan(Object.fromEntries(stageEntries));

      const ids = list.map((item) => item.id);
      if (ids.length === 0) {
        setBahanByPekerjaan({});
        setOngkosByPekerjaan({});
      } else {
        const [bahanRes, ongkosRes] = await Promise.all([
          fetchAllRows((a, b) =>
            supabase.from("biaya_bahan_pekerjaan").select("*").in("pekerjaan_id", ids).order("urutan").range(a, b),
          ),
          fetchAllRows((a, b) =>
            supabase.from("ongkos_tukang_pekerjaan").select("*").in("pekerjaan_id", ids).order("urutan").range(a, b),
          ),
        ]);
        // Tabel belum ada di DB: jangan blokir list pekerjaan
        if (bahanRes.error && !isMissingRelationError(bahanRes.error.message)) {
          setError(bahanRes.error.message);
        }
        if (ongkosRes.error && !isMissingRelationError(ongkosRes.error.message)) {
          setError(ongkosRes.error.message);
        }
        setBahanByPekerjaan(groupByPekerjaanId(bahanRes.data ?? []));
        setOngkosByPekerjaan(groupByPekerjaanId(ongkosRes.data ?? []));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat pekerjaan");
    } finally {
      setLoading(false);
    }
  }, [supabase, lokasiId, penawaranId]);

  useEffect(() => {
    void load();
    const ch = supabase
      .channel(`pekerjaan-list-${lokasiId}-${penawaranId ?? "all"}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "pekerjaan" }, () => {
        void load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "pengerjaan_jasa" }, () => {
        void load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "gambar_kerja" }, () => {
        void load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "perakitan" }, () => {
        void load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "pemasangan" }, () => {
        void load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "finishing" }, () => {
        void load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "pembayaran_penawaran" }, () => {
        void load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "invoice_penawaran" }, () => {
        void load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "penawaran" }, () => {
        void load();
      })
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "biaya_bahan_pekerjaan" },
        () => {
          void load();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "ongkos_tukang_pekerjaan" },
        () => {
          void load();
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [supabase, lokasiId, penawaranId, load]);

  const progressSummary = useMemo(() => {
    if (pekerjaan.length === 0) return { percent: 0, count: 0 };

    const ringkasan = penawaranFinance
      ? ringkasanKeuanganPenawaran(penawaranFinance.penawaran, penawaranFinance.pembayaran)
      : null;
    const usePenawaranKeuangan = Boolean(penawaranId && penawaranFinance);

    const values = pekerjaan.map((item) => {
      const stages = stagesByPekerjaan[item.id] ?? {};
      const pelunasan = usePenawaranKeuangan
        ? opsiPelunasanDariRingkasan(ringkasan)
        : pelunasanAtauBelum(item.pelunasan_pembayaran);
      const invoice = usePenawaranKeuangan
        ? opsiInvoiceDariDokumen(penawaranFinance!.invoices)
        : invoiceAtauBelum(item.invoice);

      return hitungPersentaseItemPekerjaan({
        tipe: item.tipe,
        pelunasanPembayaran: pelunasan,
        invoice,
        ketersediaanBahan: item.ketersediaan_bahan,
        catDasarBahan: catDasarAtauBelum(item.cat_dasar_bahan),
        pengerjaanJasa: stages.pengerjaanJasa?.status,
        gambarKerja: stages.gambarKerja?.status,
        perakitan: stages.perakitan?.status,
        pemasangan: stages.pemasangan?.status,
        finishing: stages.finishing?.status,
      });
    });

    const percent = Math.round(values.reduce((acc, v) => acc + v, 0) / values.length);
    return { percent, count: pekerjaan.length };
  }, [pekerjaan, stagesByPekerjaan, penawaranFinance, penawaranId]);

  useEffect(() => {
    onProgressChange?.(progressSummary);
  }, [progressSummary, onProgressChange]);

  const modalSummary = useMemo(() => {
    const items = pekerjaan.map((item) =>
      hitungModalItem(bahanByPekerjaan[item.id] ?? [], ongkosByPekerjaan[item.id] ?? []),
    );
    return {
      modalAktual: sumModalAktual(items),
      modalEstimasi: sumModalEstimasi(items),
    };
  }, [pekerjaan, bahanByPekerjaan, ongkosByPekerjaan]);

  useEffect(() => {
    onModalChange?.(modalSummary);
  }, [modalSummary, onModalChange]);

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
        keterangan: "Legacy placeholder (uang di penawaran)",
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
    if (!current || current === status) return;

    // Naik status (menunggu→proses/lengkap) wajib ikut urutan alur
    if (status !== "menunggu") {
      const blokir = pesanBlokirUbahTahap(
        item.tipe,
        item.tahap_saat_ini,
        stageKey,
        stages,
      );
      if (blokir || !tahapStageBolehDiubah(item.tipe, item.tahap_saat_ini, stageKey, stages)) {
        setError(blokir ?? "Tahap ini belum bisa diubah menurut alur.");
        return;
      }
    }

    const { error: err } = await updateStageStatus(supabase, table, stageId, status);
    if (err) {
      setError(err.message);
      return;
    }
    await load();
  }

  async function updatePerakitanTipeDanStatus(
    stageId: string,
    pekerjaanId: string,
    tipe: TipePerakitan,
    status: StatusTahap,
  ) {
    const item = pekerjaan.find((p) => p.id === pekerjaanId);
    const currentStage = stagesByPekerjaan[pekerjaanId]?.perakitan;
    if (!item || !currentStage) return;

    const currentTipe = tipePerakitanAtauWorkshop(currentStage.tipe);
    const currentStatus = currentStage.status;
    if (currentTipe === tipe && currentStatus === status) return;

    if (status !== "menunggu") {
      const stages = stagesByPekerjaan[pekerjaanId] ?? {};
      const blokir = pesanBlokirUbahTahap(
        item.tipe,
        item.tahap_saat_ini,
        "perakitan",
        stages,
      );
      if (
        blokir ||
        !tahapStageBolehDiubah(item.tipe, item.tahap_saat_ini, "perakitan", stages)
      ) {
        setError(blokir ?? "Perakitan belum bisa diubah menurut alur.");
        return;
      }
    }

    setStagesByPekerjaan((prev) => {
      const stages = prev[pekerjaanId];
      if (!stages?.perakitan) return prev;
      return {
        ...prev,
        [pekerjaanId]: {
          ...stages,
          perakitan: { ...stages.perakitan, tipe, status },
        },
      };
    });

    const { error: err } = await updateStageStatus(supabase, "perakitan", stageId, status);
    if (err) {
      setStagesByPekerjaan((prev) => {
        const stages = prev[pekerjaanId];
        if (!stages?.perakitan) return prev;
        return {
          ...prev,
          [pekerjaanId]: {
            ...stages,
            perakitan: { ...stages.perakitan, tipe: currentTipe, status: currentStatus },
          },
        };
      });
      setError(`Perakitan: ${err.message}`);
      return;
    }

    if (currentTipe !== tipe) {
      const { error: tipeErr } = await supabase.from("perakitan").update({ tipe }).eq("id", stageId);
      if (tipeErr) {
        setError(`Perakitan: ${tipeErr.message}`);
        await load();
        return;
      }
    }

    setError(null);
  }

  async function updateKetersediaanBahan(item: Pekerjaan, value: KetersediaanBahan) {
    if (item.ketersediaan_bahan === value) return;

    setPekerjaan((prev) =>
      prev.map((p) => (p.id === item.id ? { ...p, ketersediaan_bahan: value } : p)),
    );
    setLocalKetersediaanBahan(item.id, value);

    const { error: err } = await supabase
      .from("pekerjaan")
      .update({ ketersediaan_bahan: value })
      .eq("id", item.id);

    if (err) {
      if (isMissingColumnError(err.message) || isOpsiLockError(err.message)) {
        setError(null);
        return;
      }
      setPekerjaan((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, ketersediaan_bahan: item.ketersediaan_bahan } : p)),
      );
      setLocalKetersediaanBahan(item.id, item.ketersediaan_bahan);
      setError(`Ketersediaan bahan: ${err.message}`);
      return;
    }

    setError(null);
  }

  async function updateCatDasarBahan(item: Pekerjaan, value: OpsiCatDasarBahan) {
    const current = catDasarAtauBelum(item.cat_dasar_bahan);
    if (current === value) return;

    setPekerjaan((prev) =>
      prev.map((p) => (p.id === item.id ? { ...p, cat_dasar_bahan: value } : p)),
    );
    setLocalCatDasarBahan(item.id, value);

    const { error: err } = await supabase
      .from("pekerjaan")
      .update({ cat_dasar_bahan: value })
      .eq("id", item.id);

    if (err) {
      if (isMissingColumnError(err.message) || isOpsiLockError(err.message)) {
        setError(null);
        return;
      }
      setPekerjaan((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, cat_dasar_bahan: current } : p)),
      );
      setLocalCatDasarBahan(item.id, current);
      setError(`Cat dasar bahan: ${err.message}`);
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
    if (current === value) return;

    setPekerjaan((prev) =>
      prev.map((p) => (p.id === item.id ? { ...p, pelunasan_pembayaran: value } : p)),
    );
    setLocalPelunasan(item.id, value);
    setSuccess(null);

    const { error: err } = await supabase
      .from("pekerjaan")
      .update({ pelunasan_pembayaran: value })
      .eq("id", item.id);

    if (err) {
      if (isMissingColumnError(err.message) || isOpsiLockError(err.message)) {
        // UI + localStorage sudah diset; biarkan bisa diganti meski DB masih terkunci.
        setError(null);
        return;
      }
      setPekerjaan((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, pelunasan_pembayaran: current } : p)),
      );
      setLocalPelunasan(item.id, current);
      setError(`Pelunasan: ${err.message}`);
      return;
    }

    setError(null);
  }

  async function updateInvoice(item: Pekerjaan, value: OpsiInvoice) {
    const current = invoiceAtauBelum(item.invoice);
    if (current === value) return;

    setPekerjaan((prev) =>
      prev.map((p) => (p.id === item.id ? { ...p, invoice: value } : p)),
    );
    setSuccess(null);

    const { error: err } = await supabase
      .from("pekerjaan")
      .update({ invoice: value })
      .eq("id", item.id);

    if (err) {
      if (isMissingColumnError(err.message)) {
        setLocalInvoice(item.id, value);
        setError(null);
        return;
      }
      setPekerjaan((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, invoice: current } : p)),
      );
      setError(`Invoice: ${err.message}`);
      return;
    }

    setError(null);
  }

  function startEditItem(item: Pekerjaan) {
    setEditingId(item.id);
    setEditForm({
      nama: item.nama,
      tipe: item.tipe,
      ukuran: item.ukuran || "",
    });
    setSuccess(null);
    setError(null);
  }

  function cancelEditItem() {
    setEditingId(null);
    setEditForm({ nama: "", tipe: "jasa", ukuran: "" });
  }

  async function saveEditItem(item: Pekerjaan) {
    const nama = editForm.nama.trim();
    if (!nama) {
      setError("Nama item tidak boleh kosong.");
      return;
    }
    const tipeChanged = editForm.tipe !== item.tipe;
    const namaChanged = nama !== item.nama;
    const ukuranNext = editForm.ukuran.trim();
    const ukuranChanged = ukuranNext !== (item.ukuran || "");
    if (!tipeChanged && !namaChanged && !ukuranChanged) {
      cancelEditItem();
      return;
    }

    const payload: Database["public"]["Tables"]["pekerjaan"]["Update"] = {
      nama,
      ukuran: ukuranNext,
    };

    if (tipeChanged) {
      payload.tipe = editForm.tipe;
      if (editForm.tipe === "jasa") {
        payload.tahap_saat_ini = "pengerjaan";
        payload.tim_las_id = null;
        payload.tim_tukang_id = null;
        payload.mulai_las = null;
        payload.selesai_las = null;
        payload.mulai_finishing = null;
        payload.selesai_finishing = null;
        payload.mulai_rencana = null;
        payload.selesai_rencana = null;
        payload.estimasi_hari_pemasangan = 0;
        payload.estimasi_hari_finishing = 0;
        payload.tim_finishing_id = null;
      } else {
        payload.tahap_saat_ini = "gambar_kerja";
        payload.ketersediaan_bahan = "belum";
        payload.cat_dasar_bahan = "belum";
        payload.tim_las_id = null;
        payload.tim_finishing_id = null;
        payload.tim_tukang_id = null;
        payload.mulai_las = null;
        payload.selesai_las = null;
        payload.mulai_finishing = null;
        payload.selesai_finishing = null;
        payload.mulai_rencana = null;
        payload.selesai_rencana = null;
        payload.estimasi_hari_pemasangan = 2;
        payload.estimasi_hari_finishing = 1;
      }
    }

    const { error: err } = await supabase
      .from("pekerjaan")
      .update(payload)
      .eq("id", item.id);

    if (err) {
      setError(err.message);
      return;
    }

    if (tipeChanged) {
      if (editForm.tipe === "jasa_bahan") {
        setLocalKetersediaanBahan(item.id, "belum");
        setLocalCatDasarBahan(item.id, "belum");
      }
      const stages = await loadStagesForPekerjaan(
        supabase,
        item.id,
        editForm.tipe,
      );
      setStagesByPekerjaan((prev) => ({ ...prev, [item.id]: stages }));

      if (editForm.tipe === "jasa") {
        const { markJadwalSiapAndReschedule } = await import(
          "@/lib/jadwal-reschedule"
        );
        await markJadwalSiapAndReschedule(supabase, item.id);
      } else {
        const { rescheduleAllJadwal } = await import("@/lib/jadwal-reschedule");
        await rescheduleAllJadwal(supabase);
      }
    }

    setEditingId(null);
    setError(null);
    setSuccess(
      tipeChanged
        ? `Item diperbarui · tipe diganti ke ${labelTipePekerjaan(editForm.tipe)}.`
        : "Item disimpan.",
    );
    await load();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const nama = form.nama.trim();
    if (!nama) return;

    try {
      const payload = {
        lokasi_id: lokasiId,
        ...(penawaranId ? { penawaran_id: penawaranId } : {}),
        nama,
        tipe: form.tipe,
        ukuran: form.ukuran.trim(),
        qty: Math.max(0.01, Math.round((parseQty(form.qty) || 1) * 100) / 100),
        harga_jual: canEditHarga ? parseNumberId(form.harga_jual) : 0,
        opsi_downpayment: "tidak" as const,
        invoice: "belum" as const,
        pelunasan_pembayaran: "belum" as const,
        ...(form.tipe === "jasa_bahan"
          ? { ketersediaan_bahan: "belum" as const, cat_dasar_bahan: "belum" as const }
          : {}),
      };

      let createdId: string | null = null;
      const { data: created, error: insertError } = await supabase
        .from("pekerjaan")
        .insert(payload)
        .select("id")
        .single();

      if (insertError) {
        // Fallback: skema lama masih wajib downpayment_id / tanpa harga_jual / ukuran / qty
        const downpaymentId = await ensureDownpayment();
        const { harga_jual: _hj, ukuran: _uk, qty: _qty, ...rest } = payload;
        const fallbackPayload = isMissingColumnError(insertError.message)
          ? { ...rest, downpayment_id: downpaymentId }
          : { ...payload, downpayment_id: downpaymentId };
        const { data: fallback, error: fallbackError } = await supabase
          .from("pekerjaan")
          .insert(fallbackPayload)
          .select("id")
          .single();

        if (fallbackError) {
          setSuccess(null);
          setError(fallbackError.message);
          return;
        }
        createdId = fallback?.id ?? null;
      } else {
        createdId = created?.id ?? null;
      }

      if (createdId) {
        setLocalOpsiDownpayment(createdId, "tidak");
        setLocalInvoice(createdId, "belum");
        setLocalPelunasan(createdId, "belum");
        if (form.tipe === "jasa_bahan") {
          setLocalKetersediaanBahan(createdId, "belum");
          setLocalCatDasarBahan(createdId, "belum");
        } else {
          // Jasa langsung masuk antrian jadwal (pilih Team Finishing)
          await supabase
            .from("pekerjaan")
            .update({
              estimasi_hari_pemasangan: 0,
              estimasi_hari_finishing: 0,
            })
            .eq("id", createdId);
          const { markJadwalSiapAndReschedule } = await import(
            "@/lib/jadwal-reschedule"
          );
          await markJadwalSiapAndReschedule(supabase, createdId);
        }
      }

      setError(null);
      setSuccess("Pekerjaan ditambahkan ke list.");
      setForm(emptyForm);
      onHargaJualChange?.();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan pekerjaan.");
    }
  }

  async function saveHargaQty(
    item: Pekerjaan,
    input: { qty: number; hargaSatuan: number },
  ) {
    setError(null);
    const qty = Math.max(0.01, Math.round((Number(input.qty) || 1) * 100) / 100);
    const harga_jual = Math.max(0, Number(input.hargaSatuan) || 0);
    const { error: err } = await supabase
      .from("pekerjaan")
      .update({ qty, harga_jual })
      .eq("id", item.id);
    if (err) {
      setError(err.message);
      return;
    }
    setSuccess("Jumlah & harga satuan disimpan.");
    onHargaJualChange?.();
    await load();
  }

  return (
    <div className="space-y-6">
      {!embedded ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 px-5 py-4">
          <p className="text-sm text-black">Kontraktor · {kontraktorNama}</p>
          <p className="mt-1 text-lg font-semibold text-black">{alamatProyek}</p>
          <p className="mt-1 text-sm text-black">
            {variant === "produksi"
              ? "Isi detail & progress tahap di sini. Tambah item baru dari Penawaran."
              : variant === "penawaran"
                ? "Tambah list item pekerjaan di sini. Detail progress diisi di Produksi."
                : variant === "modal"
                  ? "Isi modal bahan & ongkos (khusus pemilik)."
                  : "Kelola list pekerjaan untuk proyek ini."}
          </p>
          <p className="mt-2 text-sm">
            <Link href={`/proyek/${lokasiId}`} className="text-black underline">
              Lihat penawaran proyek →
            </Link>
          </p>
        </div>
      ) : null}

      {variant === "penawaran" && penawaranId ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
          <p className="text-sm text-slate-700">
            Tambah item di sini. Bahan, perakitan, pemasangan, finishing diisi di{" "}
            <strong>Produksi</strong>. Modal hanya di Management.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/produksi/${penawaranId}`}
              className="rounded-xl border border-slate-900 bg-slate-200 px-3 py-2 text-sm font-medium text-black"
            >
              Buka Produksi →
            </Link>
            <OwnerModalLink penawaranId={penawaranId} />
          </div>
        </div>
      ) : null}

      {variant === "produksi" && penawaranId ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
          Item ditambahkan dari{" "}
          <Link
            href={`/proyek/${lokasiId}/penawaran/${penawaranId}`}
            className="font-medium underline"
          >
            Penawaran
          </Link>
          . Di sini isi detail progress saja.
        </div>
      ) : null}

      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-black">
          {error}
        </p>
      ) : null}
      {success &&
      (canCreate || canEditHarga || canEditModal || canEditWorkflow || canEditItem) ? (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-black">
          {success}
        </p>
      ) : null}

      <div
        className={
          canCreate ? "grid gap-6 xl:grid-cols-[340px_1fr]" : "grid gap-6"
        }
      >
        {canCreate ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 text-black shadow-sm">
          <h2 className="font-semibold text-black">
            {penawaranId ? "Tambah item pekerjaan" : "Tambah Pekerjaan"}
          </h2>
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
            <label className="block text-sm font-medium text-black">
              Ukuran
              <input
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-black"
                value={form.ukuran}
                placeholder="Opsional — mis. 6m, 120×80"
                onChange={(e) => setForm({ ...form, ukuran: e.target.value })}
              />
            </label>
            {canEditHarga ? (
              <>
                <label className="block text-sm font-medium text-black">
                  Jumlah
                  <input
                    type="text"
                    inputMode="decimal"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-black tabular-nums"
                    value={form.qty}
                    placeholder="1 atau 1.25"
                    onChange={(e) => setForm({ ...form, qty: e.target.value })}
                  />
                  <span className="mt-0.5 block text-xs font-normal text-slate-500">
                    Boleh 2 angka di belakang koma (mis. 1.25, 0.5)
                  </span>
                </label>
                <MoneyInput
                  label="Harga satuan"
                  value={form.harga_jual}
                  onChange={(v) => setForm({ ...form, harga_jual: v })}
                />
                <p className="text-sm text-slate-700">
                  Jumlah keseluruhan{" "}
                  <span className="font-semibold tabular-nums text-black">
                    {formatCurrency(
                      Math.max(0.01, parseQty(form.qty) || 1) *
                        parseNumberId(form.harga_jual),
                    )}
                  </span>
                </p>
              </>
            ) : null}
            <p className="text-xs text-slate-600">
              Progress diisi di Produksi.
            </p>
            <div className="pt-1">
              <button type="submit" className="rounded-xl bg-slate-200 px-4 py-2 text-sm text-black border border-slate-900">
                Tambah ke List
              </button>
            </div>
          </form>
        </section>
        ) : null}

        <section className="rounded-2xl border border-slate-200 bg-white text-black shadow-sm">
          <div className="border-b border-slate-200 px-6 py-4">
            <h2 className="font-semibold text-black">List Pekerjaan ({pekerjaan.length})</h2>
            <p className="text-sm text-black">
              {variant === "produksi"
                ? "Isi detail & status tahap di sini"
                : variant === "penawaran"
                  ? "Tambah item di sini · detail progress di Produksi"
                  : variant === "modal"
                    ? "Modal bahan & ongkos per item — buka Kelola untuk isi RAB/aktual"
                    : "Kelola status tahap langsung dari list"}
            </p>
          </div>
          <div className="p-6">
            {loading ? (
              <p className="text-sm text-black">Memuat...</p>
            ) : pekerjaan.length === 0 ? (
              <p className="text-sm text-black">
                {canCreate
                  ? "Belum ada pekerjaan. Tambahkan item pertama di form sebelah kiri."
                  : "Belum ada pekerjaan. Tambahkan item dari detail Penawaran."}
              </p>
            ) : (
              <ul className="space-y-4">
                {pekerjaan.map((item, index) => {
                  const stages = stagesByPekerjaan[item.id] ?? {};
                  const ringkasan = penawaranFinance
                    ? ringkasanKeuanganPenawaran(
                        penawaranFinance.penawaran,
                        penawaranFinance.pembayaran,
                      )
                    : null;
                  const usePenawaranKeuangan = Boolean(penawaranId && penawaranFinance);
                  const pelunasan = usePenawaranKeuangan
                    ? opsiPelunasanDariRingkasan(ringkasan)
                    : pelunasanAtauBelum(item.pelunasan_pembayaran);
                  const invoice = usePenawaranKeuangan
                    ? opsiInvoiceDariDokumen(penawaranFinance!.invoices)
                    : invoiceAtauBelum(item.invoice);
                  const opsiDownpayment = usePenawaranKeuangan
                    ? opsiDownpaymentDariRingkasan(ringkasan)
                    : downpaymentAtauTidak(item.opsi_downpayment);
                  const persentase = hitungPersentaseItemPekerjaan({
                    tipe: item.tipe,
                    pelunasanPembayaran: pelunasan,
                    invoice,
                    ketersediaanBahan: item.ketersediaan_bahan,
                    catDasarBahan: catDasarAtauBelum(item.cat_dasar_bahan),
                    pengerjaanJasa: stages.pengerjaanJasa?.status,
                    gambarKerja: stages.gambarKerja?.status,
                    perakitan: stages.perakitan?.status,
                    pemasangan: stages.pemasangan?.status,
                    finishing: stages.finishing?.status,
                  });
                  return (
                    <li key={item.id} className="rounded-xl border p-4">
                      <div>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <p className="text-xs font-medium uppercase tracking-wide text-black">
                            #{index + 1}
                          </p>
                          {canEditItem ? (
                            editingId === item.id ? null : (
                              <button
                                type="button"
                                className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-black hover:bg-slate-50"
                                onClick={() => startEditItem(item)}
                              >
                                Edit item
                              </button>
                            )
                          ) : null}
                        </div>
                        {editingId === item.id ? (
                          <form
                            className="mt-2 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
                            onSubmit={(e) => {
                              e.preventDefault();
                              runProtected(() => void saveEditItem(item));
                            }}
                          >
                            <label className="block text-sm font-medium text-black">
                              Nama
                              <input
                                required
                                className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                                value={editForm.nama}
                                onChange={(e) =>
                                  setEditForm((f) => ({
                                    ...f,
                                    nama: e.target.value,
                                  }))
                                }
                              />
                            </label>
                            <label className="block text-sm font-medium text-black">
                              Tipe
                              <select
                                className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                                value={editForm.tipe}
                                onChange={(e) =>
                                  setEditForm((f) => ({
                                    ...f,
                                    tipe: e.target.value as TipePekerjaan,
                                  }))
                                }
                              >
                                <option value="jasa">Jasa</option>
                                <option value="jasa_bahan">Jasa + Bahan</option>
                              </select>
                            </label>
                            <label className="block text-sm font-medium text-black">
                              Ukuran
                              <input
                                className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                                value={editForm.ukuran}
                                placeholder="Opsional — mis. 6m, 120×80"
                                onChange={(e) =>
                                  setEditForm((f) => ({
                                    ...f,
                                    ukuran: e.target.value,
                                  }))
                                }
                              />
                            </label>
                            {editForm.tipe !== item.tipe ? (
                              <p className="text-xs text-amber-800">
                                Ganti tipe akan menyesuaikan alur tahap & jadwal
                                (tim perlu dipilih ulang di Jadwal).
                              </p>
                            ) : null}
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="submit"
                                className="rounded-lg border border-slate-900 bg-slate-200 px-3 py-2 text-xs font-medium text-black"
                              >
                                Simpan
                              </button>
                              <button
                                type="button"
                                className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-black"
                                onClick={cancelEditItem}
                              >
                                Batal
                              </button>
                            </div>
                          </form>
                        ) : (
                          <>
                            <p className="mt-1 text-lg font-semibold text-black">
                              {item.nama}
                            </p>
                            {item.ukuran ? (
                              <p className="mt-0.5 text-sm text-slate-600">
                                Ukuran {item.ukuran}
                              </p>
                            ) : null}
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <StatusBadge status={labelTipePekerjaan(item.tipe)} />
                            </div>
                          </>
                        )}
                        {modalOnly ? null : (
                          <div className="mt-3">
                            <ProgressBar value={persentase} label="Progress" compact />
                          </div>
                        )}
                        {showHarga ? (
                          <div className="mt-3">
                            {canEditHarga ? (
                              <HargaQtyInline
                                qty={Number(item.qty) || 1}
                                hargaSatuan={Number(item.harga_jual) || 0}
                                onSave={(next) =>
                                  runProtected(() =>
                                    void saveHargaQty(item, next),
                                  )
                                }
                              />
                            ) : (
                              <p className="text-sm text-black">
                                {formatQty(Number(item.qty) || 1)} ×{" "}
                                {formatCurrency(Number(item.harga_jual) || 0)} ={" "}
                                <span className="font-semibold tabular-nums">
                                  {formatCurrency(
                                    (Number(item.qty) || 1) *
                                      (Number(item.harga_jual) || 0),
                                  )}
                                </span>
                              </p>
                            )}
                          </div>
                        ) : null}
                      </div>

                      <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                        {canEditModal ? (
                        <ModalPekerjaanPanel
                          pekerjaanId={item.id}
                          pekerjaanNama={item.nama}
                          bahan={bahanByPekerjaan[item.id] ?? []}
                          ongkos={ongkosByPekerjaan[item.id] ?? []}
                          onChange={() => void load()}
                          onError={setError}
                        />
                        ) : showModal ? (
                          <p className="text-sm text-slate-700">
                            Modal aktual{" "}
                            {formatCurrency(
                              hitungModalItem(
                                bahanByPekerjaan[item.id] ?? [],
                                ongkosByPekerjaan[item.id] ?? [],
                              ).modal_aktual,
                            )}{" "}
                            · Modal RAB{" "}
                            {formatCurrency(
                              hitungModalItem(
                                bahanByPekerjaan[item.id] ?? [],
                                ongkosByPekerjaan[item.id] ?? [],
                              ).modal_estimasi,
                            )}
                          </p>
                        ) : null}
                        {!modalOnly ? (
                        <>
                        {usePenawaranKeuangan ? (
                          <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs text-black">
                            DP / Invoice / Pelunasan mengikuti penawaran induk
                            (kelola di Modal). Invoice = utama/cicilan terbit ·
                            Pelunasan = lunas bayar. Status: DP{" "}
                            <StatusBadge status={opsiDownpayment} /> Invoice{" "}
                            <StatusBadge status={invoice} /> Pelunasan{" "}
                            <StatusBadge status={pelunasan} />
                          </div>
                        ) : (
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <p className="text-sm font-medium text-black">Downpayment</p>
                              <p className="text-xs text-black">
                                Tidak mempengaruhi progress · bisa diubah kapan saja
                              </p>
                            </div>
                            {workflowReadOnly ? (
                              <StatusBadge status={opsiDownpayment} />
                            ) : (
                              <DownpaymentPicker
                                compact
                                value={opsiDownpayment}
                                onChange={(value) =>
                                  runProtected(() => updateOpsiDownpayment(item, value))
                                }
                              />
                            )}
                          </div>
                        )}

                        {item.tipe === "jasa_bahan" ? (
                          <>
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                              <div>
                                <p className="text-sm font-medium text-black">Ketersediaan Bahan</p>
                                <p className="text-xs text-black">
                                  Update di Produksi · +{BOBOT_JASA_BAHAN_ITEM.ketersediaan_bahan}% progress saat Sudah
                                </p>
                              </div>
                              {workflowReadOnly ? (
                                <StatusBadge status={item.ketersediaan_bahan} />
                              ) : (
                                <KetersediaanBahanPicker
                                  compact
                                  value={item.ketersediaan_bahan}
                                  onChange={(value) =>
                                    runProtected(() => updateKetersediaanBahan(item, value))
                                  }
                                />
                              )}
                            </div>

                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                              <div>
                                <p className="text-sm font-medium text-black">Cat Dasar Bahan</p>
                                <p className="text-xs text-black">
                                  Update di Produksi · +{BOBOT_JASA_BAHAN_ITEM.cat_dasar_bahan}% progress saat Sudah
                                </p>
                              </div>
                              {workflowReadOnly ? (
                                <StatusBadge
                                  status={catDasarAtauBelum(item.cat_dasar_bahan)}
                                />
                              ) : (
                                <CatDasarBahanPicker
                                  compact
                                  value={catDasarAtauBelum(item.cat_dasar_bahan)}
                                  onChange={(value) =>
                                    runProtected(() => updateCatDasarBahan(item, value))
                                  }
                                />
                              )}
                            </div>
                          </>
                        ) : null}

                        {item.tipe === "jasa" && stages.pengerjaanJasa ? (
                          <StageRow
                            label="Pengerjaan Jasa"
                            status={stages.pengerjaanJasa.status}
                            readOnly={workflowReadOnly}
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

                              if (key === "gambarKerja") {
                                return (
                                  <StageRow
                                    key={key}
                                    label={label}
                                    status={stage.status}
                                    readOnly
                                    hint={
                                      <>
                                        Status dari antrian{" "}
                                        <Link
                                          href="/gambar-drafter"
                                          className="underline"
                                        >
                                          Gambar Drafter
                                        </Link>
                                      </>
                                    }
                                    onChange={() => {}}
                                  />
                                );
                              }

                              if (key === "perakitan") {
                                const blokirPerakitan = pesanBlokirUbahTahap(
                                  item.tipe,
                                  item.tahap_saat_ini,
                                  "perakitan",
                                  stages,
                                );
                                const bolehPerakitan =
                                  !blokirPerakitan || stage.status !== "menunggu";
                                return (
                                  <div key={key} className="space-y-2">
                                    <p className="text-sm font-medium text-black">{label}</p>
                                    <p className="text-xs text-slate-600">
                                      {blokirPerakitan && stage.status === "menunggu"
                                        ? blokirPerakitan
                                        : "Update di Produksi (setelah gambar selesai di Drafter)"}
                                    </p>
                                    {workflowReadOnly || !bolehPerakitan ? (
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <StatusBadge
                                          status={tipePerakitanAtauWorkshop(stage.tipe)}
                                        />
                                        <StatusBadge status={stage.status} variant="tahap" />
                                      </div>
                                    ) : (
                                      <>
                                        <p className="text-xs text-black">
                                          Pilih salah satu: Lokasi atau Workshop
                                        </p>
                                        <PerakitanTipePicker
                                          compact
                                          tipe={tipePerakitanAtauWorkshop(stage.tipe)}
                                          status={stage.status}
                                          onChange={(tipe, status) =>
                                            runProtected(() =>
                                              updatePerakitanTipeDanStatus(
                                                stage.id,
                                                item.id,
                                                tipe,
                                                status,
                                              ),
                                            )
                                          }
                                        />
                                      </>
                                    )}
                                  </div>
                                );
                              }

                              const blokir = pesanBlokirUbahTahap(
                                item.tipe,
                                item.tahap_saat_ini,
                                key,
                                stages,
                              );
                              const bolehUbah =
                                !blokir || stage.status !== "menunggu";

                              return (
                                <StageRow
                                  key={key}
                                  label={label}
                                  status={stage.status}
                                  readOnly={workflowReadOnly || !bolehUbah}
                                  hint={
                                    blokir && stage.status === "menunggu"
                                      ? blokir
                                      : key === "pemasangan" || key === "finishing"
                                        ? "Update di Produksi"
                                        : undefined
                                  }
                                  onChange={(status) =>
                                    runProtected(() =>
                                      updateStageStatusForItem(item, key, table, stage.id, status),
                                    )
                                  }
                                />
                              );
                            })
                          : null}

                        {usePenawaranKeuangan || workflowReadOnly ? null : (
                          <>
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                              <div>
                                <p className="text-sm font-medium text-black">Invoice</p>
                                <p className="text-xs text-black">
                                  +
                                  {item.tipe === "jasa"
                                    ? BOBOT_JASA_ITEM.invoice
                                    : BOBOT_JASA_BAHAN_ITEM.invoice}
                                  % progress saat Sudah
                                </p>
                              </div>
                              <InvoicePicker
                                compact
                                value={invoice}
                                onChange={(value) =>
                                  runProtected(() => updateInvoice(item, value))
                                }
                              />
                            </div>

                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                              <div>
                                <p className="text-sm font-medium text-black">Pelunasan Pembayaran</p>
                                <p className="text-xs text-black">
                                  +
                                  {item.tipe === "jasa"
                                    ? BOBOT_JASA_ITEM.pelunasan
                                    : BOBOT_JASA_BAHAN_ITEM.pelunasan}
                                  % progress saat Sudah
                                </p>
                              </div>
                              <PelunasanPembayaranPicker
                                compact
                                value={pelunasan}
                                onChange={(value) =>
                                  runProtected(() => updatePelunasanPembayaran(item, value))
                                }
                              />
                            </div>
                          </>
                        )}
                        </>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>

      {!embedded ? (
        <Link
          href={`/kontraktor/${kontraktorId}`}
          className="inline-block text-sm text-black hover:underline"
        >
          ← Kembali ke alamat proyek kontraktor
        </Link>
      ) : null}
    </div>
  );
}

function StageRow({
  label,
  status,
  onChange,
  readOnly = false,
  hint,
}: {
  label: string;
  status: StatusTahap;
  onChange: (status: StatusTahap) => void;
  readOnly?: boolean;
  hint?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-sm font-medium text-black">{label}</p>
        {hint ? <p className="text-xs text-slate-600">{hint}</p> : null}
      </div>
      {readOnly ? (
        <StatusBadge status={status} variant="tahap" />
      ) : (
        <StageStatusPicker value={status} onChange={onChange} compact />
      )}
    </div>
  );
}

function HargaQtyInline({
  qty,
  hargaSatuan,
  onSave,
}: {
  qty: number;
  hargaSatuan: number;
  onSave: (input: { qty: number; hargaSatuan: number }) => void;
}) {
  const [draftQty, setDraftQty] = useState(formatQty(qty || 1));
  const [draftHarga, setDraftHarga] = useState(String(hargaSatuan || ""));
  useEffect(() => {
    setDraftQty(formatQty(qty || 1));
  }, [qty]);
  useEffect(() => {
    setDraftHarga(String(hargaSatuan || ""));
  }, [hargaSatuan]);

  const total =
    Math.max(0.01, parseQty(draftQty) || 1) * parseNumberId(draftHarga);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="block min-w-[5rem] text-sm font-medium text-black">
          Jumlah
          <input
            type="text"
            inputMode="decimal"
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums text-black"
            value={draftQty}
            placeholder="1.25"
            onChange={(e) => setDraftQty(e.target.value)}
          />
        </label>
        <div className="min-w-[10rem] flex-1">
          <MoneyInput
            label="Harga satuan"
            value={draftHarga}
            onChange={setDraftHarga}
          />
        </div>
        <button
          type="button"
          className="rounded-lg border border-slate-900 bg-slate-200 px-3 py-2 text-xs font-medium text-black"
          onClick={() =>
            onSave({
              qty: Math.max(0.01, Math.round((parseQty(draftQty) || 1) * 100) / 100),
              hargaSatuan: parseNumberId(draftHarga),
            })
          }
        >
          Simpan
        </button>
      </div>
      <p className="text-sm text-slate-700">
        Jumlah keseluruhan{" "}
        <span className="font-semibold tabular-nums text-black">
          {formatCurrency(total)}
        </span>
      </p>
    </div>
  );
}

function isMissingRelationError(message: string) {
  const m = message.toLowerCase();
  return (
    m.includes("does not exist") ||
    m.includes("could not find the table") ||
    m.includes("schema cache")
  );
}
