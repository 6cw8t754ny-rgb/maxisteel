"use client";

import {
  optionButtonActiveClasses,
  optionButtonDisabledInactiveClasses,
  optionButtonInactiveClasses,
  optionButtonLockedClasses,
} from "@/lib/option-button-styles";
import { ketersediaanBolehDipilih, OPSI_KETERSEDIAAN_BAHAN, type KetersediaanBahan } from "@/lib/workflow";

type Props = {
  value: KetersediaanBahan;
  onChange: (value: KetersediaanBahan) => void;
  compact?: boolean;
};

export function KetersediaanBahanPicker({ value, onChange, compact = false }: Props) {
  const locked = value === "sudah";

  return (
    <div className={`flex flex-wrap ${compact ? "gap-1" : "gap-2"}`}>
      {OPSI_KETERSEDIAAN_BAHAN.map((opsi) => {
        const active = value === opsi.value;
        const optionDisabled = locked || !ketersediaanBolehDipilih(value, opsi.value);
        return (
          <button
            key={opsi.value}
            type="button"
            disabled={optionDisabled}
            onClick={() => onChange(opsi.value)}
            className={`rounded-lg border font-medium transition ${
              compact ? "px-2 py-1 text-xs" : "px-4 py-2 text-sm"
            } ${
              optionDisabled
                ? active
                  ? optionButtonLockedClasses(opsi.value)
                  : optionButtonDisabledInactiveClasses
                : active
                  ? optionButtonActiveClasses(opsi.value)
                  : optionButtonInactiveClasses
            }`}
          >
            {opsi.label}
          </button>
        );
      })}
    </div>
  );
}
