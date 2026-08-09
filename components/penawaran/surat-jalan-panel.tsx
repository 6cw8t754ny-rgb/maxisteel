"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import type { Pekerjaan, SuratJalan, SuratJalanItem } from "@/lib/database.types";
import { nextSuratJalanNomor } from "@/lib/dokumen-nomor";
import { formatDate, todayLocalISO } from "@/lib/format";
import { labelStatusSuratJalan } from "@/lib/penawaran";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = {
  penawaranId: string;
  initialList?: SuratJalanWithItems[];
  initialPekerjaan?: Pekerjaan[];
};

type SuratJalanWithItems = SuratJalan & { items: SuratJalanItem[] };

export function SuratJalanPanel({
  penawaranId,
  initialList = [],
  initialPekerjaan = [],
}: Props) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [list, setList] = useState<SuratJalanWithItems[]>(initialList);
  const [pekerjaan, setPekerjaan] = useState<Pekerjaan[]>(initialPekerjaan);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    nomor: "",
    tanggal: todayLocalISO(),
    pengirim: "",
    penerima: "",
    kendaraan: "",
    keterangan: "",
  });
  const [itemForms, setItemForms] = useState<
    Record<string, { pekerjaan_id: string; uraian: string; qty: string }>
  >({});

  const load = useCallback(async () => {
    const [sjRes, pkRes] = await Promise.all([
      supabase
        .from("surat_jalan")
        .select("*")
        .eq("penawaran_id", penawaranId)
        .order("tanggal", { ascending: false }),
      supabase
        .from("pekerjaan")
        .select("*")
        .eq("penawaran_id", penawaranId)
        .order("created_at", { ascending: true }),
    ]);

    if (sjRes.error) {
      setError(sjRes.error.message);
      return;
    }

    const rows = sjRes.data ?? [];
    const withItems = await Promise.all(
      rows.map(async (sj) => {
        const { data: items } = await supabase
          .from("surat_jalan_item")
          .select("*")
          .eq("surat_jalan_id", sj.id)
          .order("created_at", { ascending: true });
        return { ...sj, items: items ?? [] };
      }),
    );

    setList(withItems);
    setPekerjaan(pkRes.data ?? []);
    setError(null);
  }, [supabase, penawaranId]);

  const refreshNomor = useCallback(
    async (tanggal: string) => {
      try {
        const nomor = await nextSuratJalanNomor(supabase, tanggal);
        setForm((f) => ({ ...f, tanggal, nomor }));
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal membuat nomor SJ");
        setForm((f) => ({ ...f, tanggal }));
      }
    },
    [supabase],
  );

  useEffect(() => {
    load();
    void refreshNomor(todayLocalISO());
    const ch = supabase
      .channel(`surat-jalan-${penawaranId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "surat_jalan" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "surat_jalan_item" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "pekerjaan" }, load)
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [supabase, penawaranId, load, refreshNomor]);

  async function addSuratJalan(e: React.FormEvent) {
    e.preventDefault();
    let nomor: string;
    try {
      nomor = await nextSuratJalanNomor(supabase, form.tanggal);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuat nomor SJ");
      return;
    }
    const { error: err } = await supabase.from("surat_jalan").insert({
      penawaran_id: penawaranId,
      nomor,
      tanggal: form.tanggal,
      pengirim: form.pengirim.trim(),
      penerima: form.penerima.trim(),
      kendaraan: form.kendaraan.trim(),
      keterangan: form.keterangan.trim(),
      status: "draft",
    });
    if (err) {
      setError(err.message);
      return;
    }
    setForm({
      nomor: "",
      tanggal: todayLocalISO(),
      pengirim: "",
      penerima: "",
      kendaraan: "",
      keterangan: "",
    });
    await refreshNomor(todayLocalISO());
    await load();
  }

  async function updateStatus(id: string, status: SuratJalan["status"]) {
    const { error: err } = await supabase.from("surat_jalan").update({ status }).eq("id", id);
    if (err) setError(err.message);
    else await load();
  }

  async function addItem(suratJalanId: string) {
    const formState = itemForms[suratJalanId] ?? {
      pekerjaan_id: "",
      uraian: "",
      qty: "1",
    };
    const pekerjaanId = formState.pekerjaan_id || null;
    const selected = pekerjaan.find((p) => p.id === pekerjaanId);
    const uraian = formState.uraian.trim() || selected?.nama || "Item";

    const { error: err } = await supabase.from("surat_jalan_item").insert({
      surat_jalan_id: suratJalanId,
      pekerjaan_id: pekerjaanId,
      uraian,
      qty: Number(formState.qty || 1),
    });
    if (err) {
      setError(err.message);
      return;
    }
    setItemForms((prev) => ({
      ...prev,
      [suratJalanId]: { pekerjaan_id: "", uraian: "", qty: "1" },
    }));
    await load();
  }

  async function removeItem(id: string) {
    const { error: err } = await supabase.from("surat_jalan_item").delete().eq("id", id);
    if (err) setError(err.message);
    else await load();
  }

  function pekerjaanNama(id: string | null) {
    if (!id) return null;
    return pekerjaan.find((p) => p.id === id)?.nama ?? null;
  }

  return (
    <section className="rounded-2xl border bg-white p-6 shadow-sm">
      <h3 className="font-semibold text-black">Surat jalan</h3>
      <p className="mt-1 text-sm text-black">
        Satu surat jalan bisa memuat sebagian item pekerjaan dari penawaran ini.
      </p>

      {error ? (
        <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-black">
          {error}
        </p>
      ) : null}

      <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={addSuratJalan}>
        <label className="block text-sm font-medium text-black">
          Nomor SJ
          <input
            readOnly
            value={form.nomor || "—"}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-black"
          />
          <span className="mt-1 block text-xs text-slate-600">
            Otomatis: SJ + tahun + bulan + urutan (contoh SJ2608001)
          </span>
        </label>
        <Field
          label="Tanggal"
          value={form.tanggal}
          onChange={(v) => void refreshNomor(v)}
          type="date"
        />
        <Field
          label="Pengirim"
          value={form.pengirim}
          onChange={(v) => setForm({ ...form, pengirim: v })}
        />
        <Field
          label="Penerima"
          value={form.penerima}
          onChange={(v) => setForm({ ...form, penerima: v })}
        />
        <Field
          label="Kendaraan / plat"
          value={form.kendaraan}
          onChange={(v) => setForm({ ...form, kendaraan: v })}
        />
        <Field
          label="Keterangan"
          value={form.keterangan}
          onChange={(v) => setForm({ ...form, keterangan: v })}
        />
        <div className="sm:col-span-2">
          <button
            type="submit"
            className="rounded-xl border border-slate-900 bg-slate-200 px-4 py-2 text-sm text-black"
          >
            Tambah surat jalan
          </button>
        </div>
      </form>

      <ul className="mt-6 space-y-4">
        {list.length === 0 ? (
          <li className="text-sm text-slate-600">Belum ada surat jalan.</li>
        ) : null}
        {list.map((sj) => {
          const itemForm = itemForms[sj.id] ?? {
            pekerjaan_id: "",
            uraian: "",
            qty: "1",
          };
          return (
            <li key={sj.id} className="rounded-xl border px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-black">
                    {sj.nomor} · {formatDate(sj.tanggal)}
                  </p>
                  <p className="text-xs text-slate-600">
                    {sj.pengirim || "—"} → {sj.penerima || "—"}
                    {sj.kendaraan ? ` · ${sj.kendaraan}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(["draft", "dikirim", "diterima"] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => updateStatus(sj.id, status)}
                      className={`rounded-lg border px-2 py-1 text-xs ${
                        sj.status === status
                          ? "border-slate-900 bg-slate-200"
                          : "border-slate-200 bg-white"
                      }`}
                    >
                      {labelStatusSuratJalan(status)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3 border-t border-slate-100 pt-3">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Item dikirim
                </p>
                <ul className="mt-2 space-y-1">
                  {sj.items.length === 0 ? (
                    <li className="text-xs text-slate-500">Belum ada item.</li>
                  ) : null}
                  {sj.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs"
                    >
                      <span>
                        {item.uraian}
                        {pekerjaanNama(item.pekerjaan_id)
                          ? ` · ${pekerjaanNama(item.pekerjaan_id)}`
                          : ""}
                        {" · qty "}
                        {item.qty}
                      </span>
                      <button
                        type="button"
                        className="text-rose-700 hover:underline"
                        onClick={() => removeItem(item.id)}
                      >
                        Hapus
                      </button>
                    </li>
                  ))}
                </ul>

                <div className="mt-3 grid gap-2 sm:grid-cols-4">
                  <label className="block text-xs font-medium sm:col-span-2">
                    Item pekerjaan
                    <select
                      className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                      value={itemForm.pekerjaan_id}
                      onChange={(e) =>
                        setItemForms((prev) => ({
                          ...prev,
                          [sj.id]: { ...itemForm, pekerjaan_id: e.target.value },
                        }))
                      }
                    >
                      <option value="">— Manual / tanpa link —</option>
                      {pekerjaan.map((pk) => (
                        <option key={pk.id} value={pk.id}>
                          {pk.nama}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-medium">
                    Uraian
                    <input
                      className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                      value={itemForm.uraian}
                      placeholder="Opsional"
                      onChange={(e) =>
                        setItemForms((prev) => ({
                          ...prev,
                          [sj.id]: { ...itemForm, uraian: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="block text-xs font-medium">
                    Qty
                    <input
                      type="number"
                      className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
                      value={itemForm.qty}
                      onChange={(e) =>
                        setItemForms((prev) => ({
                          ...prev,
                          [sj.id]: { ...itemForm, qty: e.target.value },
                        }))
                      }
                    />
                  </label>
                </div>
                <button
                  type="button"
                  className="mt-2 rounded-lg border border-slate-900 bg-slate-200 px-3 py-1.5 text-xs text-black"
                  onClick={() => addItem(sj.id)}
                >
                  Tambah item ke SJ
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
}) {
  return (
    <label className="block text-sm font-medium text-black">
      {label}
      <input
        type={type}
        className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
