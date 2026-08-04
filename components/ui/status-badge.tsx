import { labelStatusTahap } from "@/lib/workflow";

const styles: Record<string, string> = {
  menunggu: "bg-slate-100 text-slate-700",
  proses: "bg-amber-100 text-amber-800",
  lengkap: "bg-emerald-100 text-emerald-800",
  pending: "bg-amber-100 text-amber-800",
  lunas: "bg-emerald-100 text-emerald-800",
};

type Props = {
  status: string;
  variant?: "default" | "tahap";
};

export function StatusBadge({ status, variant = "default" }: Props) {
  const style = styles[status] ?? "bg-slate-100 text-slate-700";
  const label = variant === "tahap" ? labelStatusTahap(status) : status;

  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${style}`}>
      {label}
    </span>
  );
}
