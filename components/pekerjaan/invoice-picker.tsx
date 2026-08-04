"use client";

import {
  optionButtonActiveClasses,
  optionButtonInactiveClasses,
} from "@/lib/option-button-styles";
import { OPSI_INVOICE, type OpsiInvoice } from "@/lib/workflow";

type Props = {
  value: OpsiInvoice;
  onChange: (value: OpsiInvoice) => void;
  compact?: boolean;
};

export function InvoicePicker({ value, onChange, compact = false }: Props) {
  return (
    <div className={`relative z-10 flex flex-wrap ${compact ? "gap-1" : "gap-2"}`}>
      {OPSI_INVOICE.map((opsi) => {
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
