"use client";

import {
  optionButtonActiveClasses,
  optionButtonInactiveClasses,
} from "@/lib/option-button-styles";
import {
  OPSI_STATUS_TAHAP,
  OPSI_TIPE_PERAKITAN,
  type StatusTahap,
  type TipePerakitan,
} from "@/lib/workflow";

type Props = {
  tipe: TipePerakitan;
  status: StatusTahap;
  onChange: (tipe: TipePerakitan, status: StatusTahap) => void;
  compact?: boolean;
};

export function PerakitanTipePicker({ tipe, status, onChange, compact = false }: Props) {
  return (
    <div className={`space-y-3 ${compact ? "" : "mt-1"}`}>
      <div>
        <p className={`font-medium text-black ${compact ? "text-xs" : "text-sm"}`}>
          Pilih salah satu
        </p>
        <div className={`mt-2 flex flex-wrap ${compact ? "gap-1" : "gap-2"}`}>
          {OPSI_TIPE_PERAKITAN.map((opsi) => {
            const active = tipe === opsi.value;
            return (
              <button
                key={opsi.value}
                type="button"
                onClick={() => onChange(opsi.value, status)}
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
      </div>

      <div>
        <p className={`font-medium text-black ${compact ? "text-xs" : "text-sm"}`}>
          Status {tipe === "lokasi" ? "Lokasi" : "Workshop"}
        </p>
        <div className={`mt-2 flex flex-wrap ${compact ? "gap-1" : "gap-2"}`}>
          {OPSI_STATUS_TAHAP.map((opsi) => {
            const active = status === opsi.value;
            return (
              <button
                key={opsi.value}
                type="button"
                onClick={() => onChange(tipe, opsi.value)}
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
      </div>
    </div>
  );
}
