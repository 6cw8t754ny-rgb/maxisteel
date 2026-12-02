"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import type {
  BiayaBahanPekerjaan,
  Lokasi,
  OngkosTukangPekerjaan,
  PembayaranPenawaran,
  Penawaran,
} from "@/lib/database.types";
import { useProtectedAction } from "@/hooks/use-protected-action";
import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import {
  HARI_SEBELUM_ARSIP,
  semuaAnakDiArsip,
  statusArsipDariSelesai,
  tanggalBayarTerakhirDari,
} from "@/lib/arsip-proyek";
import { formatCurrency, formatDate } from "@/lib/format";
import {
  groupByPekerjaanId,
  hitungModalItem,
  sumModalAktual,
  sumModalEstimasi,
} from "@/lib/modal";
import {
  persentaseGabunganKeuanganPekerjaan,
  rataRataPersentase,
  rataRataProgressPekerjaan,
  ringkasanKeuanganPenawaran,
} from "@/lib/penawaran";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

type Props = {
  kontraktorId: string;
  kontraktorNama: string;
  initialRows?: Lokasi[];
  initialProgress?: Record<string, number>;
  initialError?: string | null;
};

const empty = { alamat: "" };

async function withTimeout<T>(promise: PromiseLike<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timeout setelah ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isMissingRelationError(message: string) {
  const m = message.toLowerCase();
  return (
    m.includes("does not exist") ||
    m.includes("could not find the table") ||
    m.includes("schema cache")
  );
}

export function LokasiManager({
  kontraktorId,
  kontraktorNama,
  initialRows = [],
  initialProgress = {},
  initialError = null,
}: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const runProtected = useProtectedAction();
  const { isAuthenticated, isConfigured, isLoading: authLoading } = useEditAuth();
  const showModal = !isConfigured || isAuthenticated;
  const [rows, setRows] = useState<Lokasi[]>(initialRows);
  const [progressByLokasi, setProgressByLokasi] =
    useState<Record<string, number>>(initialProgress);
  const [modalByLokasi, setModalByLokasi] = useState<
    Record<string, { aktual: number; estimasi: number }>
  >({});
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(initialRows.length === 0 && !initialError);
  const [error, setError] = useState<string | null>(initialError);
  const [success, setSuccess] = useState<string | null>(null);
  const [tab, setTab] = useState<"aktif" | "arsip">("aktif");
  const [arsipByLokasi, setArsipByLokasi] = useState<
    Record<string, { diArsip: boolean; arsipPada: string | null }>
  >({});

  const loadProgressForRows = useCallback(
    async (lokasiRows: Lokasi[]) => {
      if (lokasiRows.length === 0) {
        setProgressByLokasi({});
        setModalByLokasi({});
        setArsipByLokasi({});
        return;
      }

      const entries = await withTimeout(
        Promise.all(
          lokasiRows.map(async (lokasi) => {
            const { data: penawaranRows } = await supabase
              .from("penawaran")
              .select("*")
              .eq("lokasi_id", lokasi.id);

            const list = (penawaranRows ?? []) as Penawaran[];
            if (list.length === 0) {
              return {
                id: lokasi.id,
                progress: 0,
                modalAktual: 0,
                modalEstimasi: 0,
                diArsip: false,
                arsipPada: null as string | null,
              };
            }

            const penawaranIds = list.map((pn) => pn.id);

            const [penawaranMeta, pekerjaanRes] = await Promise.all([
              Promise.all(
                list.map(async (pn) => {
                  const [payRes, pkRes] = await Promise.all([
                    supabase
                      .from("pembayaran_penawaran")
                      .select("jenis, jumlah, tanggal_bayar")
                      .eq("penawaran_id", pn.id),
                    supabase
                      .from("pekerjaan")
                      .select("persentase_total")
                      .eq("penawaran_id", pn.id),
                  ]);

                  const pembayaran = (payRes.data ?? []) as Pick<
                    PembayaranPenawaran,
                    "jenis" | "jumlah" | "tanggal_bayar"
                  >[];
                  const ringkasan = ringkasanKeuanganPenawaran(
                    pn,
                    pembayaran as PembayaranPenawaran[],
                  );
                  const pctPekerjaan = rataRataProgressPekerjaan(pkRes.data ?? []);
                  const pctGabungan = persentaseGabunganKeuanganPekerjaan(
                    ringkasan.pctTotalBayar,
                    pctPekerjaan,
                  );
                  const arsip = statusArsipDariSelesai({
                    pctGabungan,
                    pelunasanLunas: ringkasan.pelunasanLunas,
                    tanggalBayarTerakhir: tanggalBayarTerakhirDari(pembayaran),
                  });
                  return { pctGabungan, arsip };
                }),
              ),
              supabase
                .from("pekerjaan")
                .select("id")
                .in("penawaran_id", penawaranIds),
            ]);

            const gabunganList = penawaranMeta.map((m) => m.pctGabungan);
            const diArsip = semuaAnakDiArsip(
              penawaranMeta.map((m) => ({ diArsip: m.arsip.diArsip })),
            );
            const arsipDates = penawaranMeta
              .map((m) => m.arsip.arsipPada)
              .filter((d): d is string => Boolean(d));
            const arsipPada =
              arsipDates.length > 0
                ? arsipDates.reduce((a, b) => (a > b ? a : b))
                : null;

            const pekerjaanIds = (pekerjaanRes.data ?? []).map((p) => p.id as string);
            let modalAktual = 0;
            let modalEstimasi = 0;
            if (pekerjaanIds.length > 0) {
              const [bahanRes, ongkosRes] = await Promise.all([
                fetchAllRows((a, b) =>
                  supabase
                    .from("biaya_bahan_pekerjaan")
                    .select("pekerjaan_id, qty, harga_rencana, harga_beli, status")
                    .in("pekerjaan_id", pekerjaanIds)
                    .order("urutan")
                    .range(a, b),
                ),
                fetchAllRows((a, b) =>
                  supabase
                    .from("ongkos_tukang_pekerjaan")
                    .select("pekerjaan_id, jumlah, status")
                    .in("pekerjaan_id", pekerjaanIds)
                    .order("urutan")
                    .range(a, b),
                ),
              ]);

              if (
                (!bahanRes.error || isMissingRelationError(bahanRes.error.message)) &&
                (!ongkosRes.error || isMissingRelationError(ongkosRes.error.message))
              ) {
                const bahanBy = groupByPekerjaanId(
                  (bahanRes.data ?? []) as Pick<
                    BiayaBahanPekerjaan,
                    "pekerjaan_id" | "qty" | "harga_rencana" | "harga_beli" | "status"
                  >[],
                );
                const ongkosBy = groupByPekerjaanId(
                  (ongkosRes.data ?? []) as Pick<
                    OngkosTukangPekerjaan,
                    "pekerjaan_id" | "jumlah" | "status"
                  >[],
                );
                const items = pekerjaanIds.map((id) =>
                  hitungModalItem(bahanBy[id] ?? [], ongkosBy[id] ?? []),
                );
                modalAktual = sumModalAktual(items);
                modalEstimasi = sumModalEstimasi(items);
              }
            }

            return {
              id: lokasi.id,
              progress: rataRataPersentase(gabunganList),
              modalAktual,
              modalEstimasi,
              diArsip,
              arsipPada,
            };
          }),
        ),
        20000,
        "Load progress proyek",
      );

      setProgressByLokasi(Object.fromEntries(entries.map((e) => [e.id, e.progress])));
      setModalByLokasi(
        Object.fromEntries(
          entries.map((e) => [
            e.id,
            { aktual: e.modalAktual, estimasi: e.modalEstimasi },
          ]),
        ),
      );
      setArsipByLokasi(
        Object.fromEntries(
          entries.map((e) => [
            e.id,
            { diArsip: e.diArsip, arsipPada: e.arsipPada },
          ]),
        ),
      );
    },
    [supabase],
  );

  const load = useCallback(async () => {
    try {
      const { data, error: err } = await withTimeout(
        supabase
          .from("lokasi")
          .select("*")
          .eq("kontraktor_id", kontraktorId)
          .order("created_at", { ascending: false }),
        10000,
        "Load alamat proyek",
      );

      if (err) {
        setError(err.message);
        return;
      }
      setError(null);
      const nextRows = data ?? [];
      setRows(nextRows);
      await loadProgressForRows(nextRows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat alamat proyek");
    } finally {
      setLoading(false);
    }
  }, [supabase, kontraktorId, loadProgressForRows]);

  useEffect(() => {
    void load();
    const channel = supabase
      .channel(`lokasi-${kontraktorId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "lokasi" }, () => {
        void load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "penawaran" }, () => {
        void load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "pembayaran_penawaran" }, () => {
        void load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "pekerjaan" }, () => {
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
      void supabase.removeChannel(channel);
    };
  }, [supabase, kontraktorId, load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const alamat = form.alamat.trim();
    if (!alamat) return;

    const save = async () => {
      try {
        const nama = `${kontraktorNama} — Proyek ${rows.length + (editingId ? 0 : 1)}`;
        const payload = { alamat, kontraktor_id: kontraktorId };

        const result = editingId
          ? await withTimeout(
              supabase.from("lokasi").update({ alamat }).eq("id", editingId),
              10000,
              "Update alamat",
            )
          : await withTimeout(
              supabase.from("lokasi").insert({ ...payload, nama }),
              10000,
              "Tambah alamat",
            );

        if (result.error) {
          setSuccess(null);
          setError(result.error.message);
          return;
        }

        setError(null);
        setSuccess(editingId ? "Alamat proyek diperbarui." : "Alamat proyek ditambahkan.");
        setForm(empty);
        setEditingId(null);
        await load();
      } catch (err) {
        setSuccess(null);
        setError(err instanceof Error ? err.message : "Gagal menyimpan alamat proyek");
      }
    };

    if (editingId) runProtected(save);
    else void save();
  }

  async function remove(row: Lokasi) {
    runProtected(async () => {
      if (!confirm("Hapus alamat proyek ini?")) return;
      try {
        const { error: err } = await withTimeout(
          supabase.from("lokasi").delete().eq("id", row.id),
          10000,
          "Hapus alamat",
        );
        if (err) {
          setError(err.message);
          return;
        }
        setError(null);
        setSuccess("Alamat proyek dihapus.");
        await load();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal menghapus alamat proyek");
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border bg-white p-6 shadow-sm">
        <h2 className="text-xl font-semibold text-black">{kontraktorNama}</h2>
        <p className="mt-1 text-sm text-black">
          Satu nama kontraktor dapat memiliki beberapa alamat proyek.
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

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border bg-white p-6 shadow-sm">
          <h2 className="font-semibold text-black">
            {editingId ? "Edit alamat proyek" : "Tambah alamat proyek"}
          </h2>
          <form className="mt-4 space-y-3" onSubmit={submit}>
            <label className="block text-sm font-medium text-black">
              Alamat proyek
              <input
                required
                className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                value={form.alamat}
                placeholder="Contoh: Jl. Melati No. 12, Bandung"
                onChange={(e) => setForm({ alamat: e.target.value })}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className="rounded-xl border border-slate-900 bg-slate-200 px-4 py-2 text-sm text-black"
              >
                {editingId ? "Simpan perubahan" : "Tambah"}
              </button>
              {editingId ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setForm(empty);
                  }}
                  className="rounded-xl border px-4 py-2 text-sm"
                >
                  Batal
                </button>
              ) : null}
            </div>
          </form>
        </section>

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setTab("aktif")}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  tab === "aktif"
                    ? "border-slate-900 bg-slate-200 text-black"
                    : "bg-white text-slate-700"
                }`}
              >
                Aktif
              </button>
              <button
                type="button"
                onClick={() => setTab("arsip")}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  tab === "arsip"
                    ? "border-slate-900 bg-slate-200 text-black"
                    : "bg-white text-slate-700"
                }`}
              >
                Arsip
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Semua penawaran 100%+lunas → arsip setelah {HARI_SEBELUM_ARSIP} hari
            </p>
          </div>
          {loading ? (
            <div className="rounded-2xl border bg-white p-6 shadow-sm">
              <p className="text-sm text-black">Memuat...</p>
            </div>
          ) : rows.length === 0 ? (
            <div className="rounded-2xl border bg-white p-6 shadow-sm">
              <p className="text-sm text-black">
                Belum ada alamat proyek. Tambahkan alamat pertama di form sebelah kiri.
              </p>
            </div>
          ) : (
            rows
              .filter((row) => {
                const diArsip = arsipByLokasi[row.id]?.diArsip ?? false;
                return tab === "arsip" ? diArsip : !diArsip;
              })
              .map((row) => {
              const pct = progressByLokasi[row.id] ?? 0;
              const modal = modalByLokasi[row.id] ?? { aktual: 0, estimasi: 0 };
              const arsip = arsipByLokasi[row.id];
              return (
                <article
                  key={row.id}
                  className="overflow-hidden rounded-2xl border bg-white shadow-sm"
                >
                  <div className="flex items-center justify-between gap-4 border-b px-6 py-4">
                    <div className="min-w-0">
                      <h2 className="truncate text-lg font-semibold text-black">
                        {row.alamat}
                        {arsip?.diArsip ? (
                          <span className="ml-2 text-xs font-normal text-slate-500">
                            Arsip
                          </span>
                        ) : null}
                      </h2>
                      {!authLoading && showModal ? (
                        <p className="mt-1 text-xs text-slate-600">
                          Modal aktual{" "}
                          <span className="font-semibold tabular-nums text-black">
                            {formatCurrency(modal.aktual)}
                          </span>
                          {" · "}
                          Modal RAB{" "}
                          <span className="font-semibold tabular-nums text-black">
                            {formatCurrency(modal.estimasi)}
                          </span>
                        </p>
                      ) : null}
                      {!arsip?.diArsip && arsip?.arsipPada && pct >= 100 ? (
                        <p className="mt-1 text-xs text-amber-700">
                          Masuk arsip mulai {formatDate(arsip.arsipPada)}
                        </p>
                      ) : null}
                    </div>
                    <p
                      className={`shrink-0 text-3xl font-semibold tabular-nums leading-none sm:text-4xl ${
                        pct >= 100 ? "text-green-600" : "text-red-600"
                      }`}
                    >
                      {pct}%
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 p-4">
                    <Link
                      href={`/proyek/${row.id}`}
                      className="rounded-lg border px-3 py-1 text-xs font-medium"
                    >
                      Penawaran
                    </Link>
                    <button
                      type="button"
                      onClick={() =>
                        runProtected(() => {
                          setEditingId(row.id);
                          setForm({ alamat: row.alamat });
                        })
                      }
                      className="rounded-lg border px-3 py-1 text-xs"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(row)}
                      className="rounded-lg border border-rose-200 px-3 py-1 text-xs text-black"
                    >
                      Hapus
                    </button>
                  </div>
                </article>
              );
            })
          )}
          {!loading &&
          rows.length > 0 &&
          rows.filter((row) => {
            const diArsip = arsipByLokasi[row.id]?.diArsip ?? false;
            return tab === "arsip" ? diArsip : !diArsip;
          }).length === 0 ? (
            <div className="rounded-2xl border border-dashed bg-white p-6 text-center text-sm text-slate-600">
              {tab === "arsip"
                ? "Belum ada alamat di arsip."
                : "Tidak ada alamat aktif (semua sudah di arsip)."}
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
