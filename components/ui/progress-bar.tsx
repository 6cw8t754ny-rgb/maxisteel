type Props = {
  value: number;
  label?: string;
  compact?: boolean;
};

export function ProgressBar({ value, label, compact = false }: Props) {
  const pct = Math.min(100, Math.max(0, Math.round(value)));

  return (
    <div className={compact ? "space-y-1" : "space-y-2"}>
      <div className="flex items-center justify-between gap-2">
        {label ? (
          <span className={`font-medium text-black ${compact ? "text-xs" : "text-sm"}`}>
            {label}
          </span>
        ) : (
          <span />
        )}
        <span className={`font-semibold tabular-nums text-black ${compact ? "text-xs" : "text-sm"}`}>
          {pct}%
        </span>
      </div>
      <div
        className={`w-full overflow-hidden rounded-full bg-slate-200 ${compact ? "h-1.5" : "h-2.5"}`}
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full rounded-full bg-slate-900 transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
