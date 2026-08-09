import {
  labelStatusOpsi,
  optionStatusBadgeClasses,
} from "@/lib/option-button-styles";

const KNOWN_STATUS = new Set([
  "belum",
  "sudah",
  "menunggu",
  "proses",
  "lengkap",
  "selesai",
  "tidak",
  "ada",
  "lokasi",
  "workshop",
]);

type Props = {
  /** Nilai status (belum/sudah/menunggu/…) atau label bebas (mis. tipe pekerjaan). */
  status: string;
  /** Override teks tampilan. */
  label?: string;
  /** @deprecated labelStatusOpsi sudah dipakai otomatis untuk nilai dikenal */
  variant?: "default" | "tahap";
};

/**
 * Badge status — untuk opsi workflow memakai warna sama dengan tombol desktop
 * (Belum/Menunggu merah, Sudah/Selesai hijau, Proses kuning).
 */
export function StatusBadge({ status, label }: Props) {
  const key = status.toLowerCase();
  if (KNOWN_STATUS.has(key)) {
    return (
      <span className={optionStatusBadgeClasses(key)}>
        {label ?? labelStatusOpsi(key)}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-medium text-black">
      {label ?? status}
    </span>
  );
}
