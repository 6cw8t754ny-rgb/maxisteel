"use client";

import { formatNumberId, parseNumberId } from "@/lib/format";

type Props = {
  label: string;
  value: string;
  onChange: (digits: string) => void;
  required?: boolean;
  placeholder?: string;
  disabled?: boolean;
};

/**
 * Input nominal Rupiah dengan pemisah ribuan titik.
 * `value` disimpan sebagai digit mentah ("1000000"); tampilan "1.000.000".
 */
export function MoneyInput({
  label,
  value,
  onChange,
  required,
  placeholder,
  disabled,
}: Props) {
  const display = value === "" ? "" : formatNumberId(value);

  return (
    <label className="block text-sm font-medium text-black">
      {label}
      <input
        type="text"
        inputMode="numeric"
        required={required}
        disabled={disabled}
        placeholder={placeholder ?? "0"}
        className="mt-1 w-full rounded-xl border px-3 py-2 text-sm tabular-nums disabled:bg-slate-50 disabled:text-slate-600"
        value={display}
        onChange={(e) => {
          if (disabled) return;
          const digits = e.target.value.replace(/[^\d]/g, "");
          // hilangkan leading zero berlebih, kecuali "0"
          const normalized = digits.replace(/^0+(?=\d)/, "");
          onChange(normalized);
        }}
        onBlur={() => {
          if (disabled || value === "") return;
          onChange(String(parseNumberId(value)));
        }}
      />
    </label>
  );
}
