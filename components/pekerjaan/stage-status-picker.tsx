"use client";

import {
  optionButtonActiveClasses,
  optionButtonDisabledInactiveClasses,
  optionButtonInactiveClasses,
  optionButtonLockedClasses,
} from "@/lib/option-button-styles";
import { statusBolehDipilih } from "@/lib/pekerjaan-stages";
import { OPSI_STATUS_TAHAP, type StatusTahap } from "@/lib/workflow";

type Props = {
  value: StatusTahap;
  onChange: (status: StatusTahap) => void;
  compact?: boolean;
  disabled?: boolean;
};

export function StageStatusPicker({ value, onChange, compact = false, disabled = false }: Props) {
  const locked = disabled || value === "lengkap";

  return (
    <div className={`flex flex-wrap ${compact ? "gap-1" : "gap-2"}`}>
      {OPSI_STATUS_TAHAP.map((opsi) => {
        const active = value === opsi.value;
        const optionDisabled = locked || !statusBolehDipilih(value, opsi.value);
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
