"use client";

import {
  optionButtonActiveClasses,
  optionButtonInactiveClasses,
  optionButtonLockedClasses,
  optionButtonUnselectableClasses,
} from "@/lib/option-button-styles";
import { pelunasanBolehDipilih, OPSI_PELUNASAN_PEMBAYARAN, type PelunasanPembayaran } from "@/lib/workflow";

type Props = {
  value: PelunasanPembayaran;
  onChange: (value: PelunasanPembayaran) => void;
  compact?: boolean;
};

export function PelunasanPembayaranPicker({ value, onChange, compact = false }: Props) {
  const locked = value === "sudah";

  return (
    <div className={`relative z-10 flex flex-wrap ${compact ? "gap-1" : "gap-2"}`}>
      {OPSI_PELUNASAN_PEMBAYARAN.map((opsi) => {
        const active = value === opsi.value;
        const bolehKlik = !locked && pelunasanBolehDipilih(value, opsi.value);

        return (
          <button
            key={opsi.value}
            type="button"
            onClick={() => {
              if (bolehKlik) onChange(opsi.value);
            }}
            className={`rounded-lg border font-medium transition ${
              compact ? "px-2 py-1 text-xs" : "px-4 py-2 text-sm"
            } ${
              locked && active
                ? optionButtonLockedClasses(opsi.value)
                : active
                  ? optionButtonActiveClasses(opsi.value)
                  : bolehKlik
                    ? `${optionButtonInactiveClasses} cursor-pointer`
                    : optionButtonUnselectableClasses
            }`}
          >
            {opsi.label}
          </button>
        );
      })}
    </div>
  );
}
