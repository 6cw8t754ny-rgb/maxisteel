"use client";

import { OPSI_KETERSEDIAAN_BAHAN, type KetersediaanBahan } from "@/lib/workflow";

type Props = {
  value: KetersediaanBahan;
  onChange: (value: KetersediaanBahan) => void;
  compact?: boolean;
};

export function KetersediaanBahanPicker({ value, onChange, compact = false }: Props) {
  return (
    <div className={`flex flex-wrap ${compact ? "gap-1" : "gap-2"}`}>
      {OPSI_KETERSEDIAAN_BAHAN.map((opsi) => {
        const active = value === opsi.value;
        return (
          <button
            key={opsi.value}
            type="button"
            onClick={() => onChange(opsi.value)}
            className={`rounded-lg border font-medium transition ${
              compact ? "px-2 py-1 text-xs" : "px-4 py-2 text-sm"
            } ${
              active
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-white text-black hover:bg-slate-50"
            }`}
          >
            {opsi.label}
          </button>
        );
      })}
    </div>
  );
}
