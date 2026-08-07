"use client";

import { optionButtonInactiveClasses } from "@/lib/option-button-styles";
import { OPSI_CAT_DASAR_BAHAN, type OpsiCatDasarBahan } from "@/lib/workflow";

/** Warna khusus cat dasar — beda dari Belum/Sudah invoice & pelunasan (merah/hijau) */
const CAT_DASAR_ACTIVE: Record<OpsiCatDasarBahan, string> = {
  belum: "border-orange-400 bg-orange-200 text-black",
  sudah: "border-teal-400 bg-teal-200 text-black",
};

type Props = {
  value: OpsiCatDasarBahan;
  onChange: (value: OpsiCatDasarBahan) => void;
  compact?: boolean;
};

export function CatDasarBahanPicker({ value, onChange, compact = false }: Props) {
  return (
    <div className={`flex flex-wrap ${compact ? "gap-1" : "gap-2"}`}>
      {OPSI_CAT_DASAR_BAHAN.map((opsi) => {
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
                ? CAT_DASAR_ACTIVE[opsi.value]
                : `${optionButtonInactiveClasses} cursor-pointer`
            }`}
          >
            {opsi.label}
          </button>
        );
      })}
    </div>
  );
}
