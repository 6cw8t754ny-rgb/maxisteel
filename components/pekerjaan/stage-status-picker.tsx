"use client";

import {
  optionButtonActiveClasses,
  optionButtonDisabledInactiveClasses,
  optionButtonInactiveClasses,
  optionButtonLockedClasses,
} from "@/lib/option-button-styles";
import { OPSI_STATUS_TAHAP, type StatusTahap } from "@/lib/workflow";

type Props = {
  value: StatusTahap;
  onChange: (status: StatusTahap) => void;
  compact?: boolean;
  disabled?: boolean;
};

export function StageStatusPicker({ value, onChange, compact = false, disabled = false }: Props) {
  return (
    <div className={`flex flex-wrap ${compact ? "gap-1" : "gap-2"}`}>
      {OPSI_STATUS_TAHAP.map((opsi) => {
        const active = value === opsi.value;
        return (
          <button
            key={opsi.value}
            type="button"
            disabled={disabled}
            onClick={() => {
              if (!disabled) onChange(opsi.value);
            }}
            className={`rounded-lg border font-medium transition ${
              compact ? "px-2 py-1 text-xs" : "px-4 py-2 text-sm"
            } ${
              disabled
                ? active
                  ? optionButtonLockedClasses(opsi.value)
                  : optionButtonDisabledInactiveClasses
                : active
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
