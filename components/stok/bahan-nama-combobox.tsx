"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

import { useEditAuth } from "@/components/edit-auth/edit-auth-provider";
import {
  bangunSaranBahan,
  labelBahanMaster,
  parseLabelBahan,
  resolveBahanDenganAlias,
  type BahanAliasRow,
  type BahanSaran,
} from "@/lib/bahan-saran";
import type { BahanMaster } from "@/lib/database.types";
import { loadBahanSaranData } from "@/lib/stok-sync";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Props = {
  label?: string;
  value: string;
  onChange: (value: string, selected?: BahanMaster | null) => void;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  /** Prefetch dari parent (hindari fetch berulang). */
  master?: BahanMaster[];
  aliases?: BahanAliasRow[];
  className?: string;
  hint?: string;
  /** Default true: opsi jadikan master bila belum ada di daftar. */
  allowCreateMaster?: boolean;
};

export function BahanNamaCombobox({
  label = "Nama bahan",
  value,
  onChange,
  placeholder = "Ketik nama atau alias…",
  required,
  disabled,
  master: masterProp,
  aliases: aliasesProp,
  className,
  hint,
  allowCreateMaster = true,
}: Props) {
  const listId = useId();
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const { canManageStok, auditInsert } = useEditAuth();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [master, setMaster] = useState<BahanMaster[]>(masterProp ?? []);
  const [aliases, setAliases] = useState<BahanAliasRow[]>(aliasesProp ?? []);
  const [highlight, setHighlight] = useState(0);
  const [busyCreate, setBusyCreate] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    if (masterProp) setMaster(masterProp);
  }, [masterProp]);
  useEffect(() => {
    if (aliasesProp) setAliases(aliasesProp);
  }, [aliasesProp]);

  useEffect(() => {
    if (masterProp && aliasesProp) return;
    let cancelled = false;
    void (async () => {
      try {
        const data = await loadBahanSaranData(supabase);
        if (cancelled) return;
        if (!masterProp) setMaster(data.master);
        if (!aliasesProp) setAliases(data.aliases);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, masterProp, aliasesProp]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const saran = useMemo(
    () => bangunSaranBahan(master, aliases, value, 12),
    [master, aliases, value],
  );

  const sudahAda = useMemo(() => {
    const t = value.trim();
    if (!t) return true;
    return resolveBahanDenganAlias(master, aliases, t, "").ok;
  }, [master, aliases, value]);

  const showCreate =
    allowCreateMaster &&
    canManageStok &&
    value.trim().length > 0 &&
    !sudahAda;

  const totalOptions = saran.length + (showCreate ? 1 : 0);
  const createIndex = showCreate ? saran.length : -1;

  useEffect(() => {
    setHighlight(0);
    setCreateError(null);
  }, [value, open]);

  function pilih(s: BahanSaran) {
    const labelText = labelBahanMaster(s.bahan);
    onChange(labelText, s.bahan);
    setOpen(false);
  }

  async function buatMasterBaru() {
    const raw = value.trim();
    if (!raw || busyCreate || !canManageStok) return;
    const { nama, ukuran } = parseLabelBahan(raw);
    if (!nama) return;

    setBusyCreate(true);
    setCreateError(null);
    try {
      const audit = auditInsert();
      const { data, error } = await supabase
        .from("bahan_master")
        .insert({
          nama,
          ukuran,
          satuan: "pcs",
          stok_min: 0,
          harga_acuan: 0,
          aktif: true,
          ...audit,
        })
        .select("*")
        .single();
      if (error) {
        setCreateError(
          /duplicate|unique/i.test(error.message)
            ? "Nama + ukuran ini sudah ada di katalog."
            : error.message,
        );
        return;
      }
      const bahan = data as BahanMaster;
      setMaster((prev) => [...prev, bahan]);
      onChange(labelBahanMaster(bahan), bahan);
      setOpen(false);
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "Gagal membuat master",
      );
    } finally {
      setBusyCreate(false);
    }
  }

  const showList = open && !disabled && totalOptions > 0;

  return (
    <div ref={wrapRef} className={`relative block ${className || ""}`}>
      {label ? (
        <span className="text-xs font-medium text-black">{label}</span>
      ) : null}
      <input
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        required={required}
        disabled={disabled}
        className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm disabled:bg-slate-50"
        placeholder={placeholder}
        value={value}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value, null);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "Enter")) {
            setOpen(true);
            return;
          }
          if (!open) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setHighlight((h) =>
              Math.min(h + 1, Math.max(totalOptions - 1, 0)),
            );
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHighlight((h) => Math.max(h - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (highlight === createIndex && showCreate) {
              void buatMasterBaru();
            } else if (saran[highlight]) {
              pilih(saran[highlight]!);
            }
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {hint ? (
        <p className="mt-1 text-[11px] text-slate-500">{hint}</p>
      ) : null}
      {createError ? (
        <p className="mt-1 text-[11px] text-rose-700">{createError}</p>
      ) : null}

      {showList ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-30 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-md"
        >
          {saran.map((s, i) => (
            <li key={s.bahan.id} role="option" aria-selected={i === highlight}>
              <button
                type="button"
                className={`flex w-full flex-col items-start px-3 py-1.5 text-left ${
                  i === highlight ? "bg-slate-50" : "hover:bg-slate-50"
                }`}
                onMouseEnter={() => setHighlight(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pilih(s);
                }}
              >
                <span className="font-medium text-black">{s.label}</span>
                <span className="text-[11px] text-slate-500">
                  {s.matchVia === "alias" && s.aliasText
                    ? `Alias: ${s.aliasText}`
                    : s.bahan.satuan
                      ? `Satuan: ${s.bahan.satuan}`
                      : "Katalog"}
                </span>
              </button>
            </li>
          ))}
          {showCreate ? (
            <li role="option" aria-selected={highlight === createIndex}>
              <button
                type="button"
                disabled={busyCreate}
                className={`flex w-full flex-col items-start border-t border-slate-100 px-3 py-2 text-left ${
                  highlight === createIndex ? "bg-amber-50" : "hover:bg-amber-50/70"
                }`}
                onMouseEnter={() => setHighlight(createIndex)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  void buatMasterBaru();
                }}
              >
                <span className="font-medium text-black">
                  {busyCreate
                    ? "Menyimpan master…"
                    : `Jadikan master baru: ${value.trim()}`}
                </span>
                <span className="text-[11px] text-slate-500">
                  Belum ada di daftar — simpan sebagai nama resmi katalog
                </span>
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
