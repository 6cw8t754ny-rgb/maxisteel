import { labelStatusTahap } from "@/lib/workflow";

const styles: Record<string, string> = {
  menunggu: "bg-slate-100 text-black",
  proses: "bg-amber-100 text-black",
  lengkap: "bg-emerald-100 text-black",
  pending: "bg-amber-100 text-black",
  lunas: "bg-emerald-100 text-black",
};

type Props = {
  status: string;
  variant?: "default" | "tahap";
};

export function StatusBadge({ status, variant = "default" }: Props) {
  const style = styles[status] ?? "bg-slate-100 text-black";
  const label = variant === "tahap" ? labelStatusTahap(status) : status;

  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${style}`}>
      {label}
    </span>
  );
}
