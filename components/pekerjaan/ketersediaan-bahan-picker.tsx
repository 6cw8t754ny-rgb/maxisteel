"use client";

import {
  optionButtonActiveClasses,
  optionButtonInactiveClasses,
} from "@/lib/option-button-styles";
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
                ? optionButtonActiveClasses(opsi.value)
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
