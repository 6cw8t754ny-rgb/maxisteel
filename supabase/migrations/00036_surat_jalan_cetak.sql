-- Kunci cetak / PDF surat jalan (Epson LX310 NCR)
alter table public.surat_jalan
  add column if not exists pdf_dibuat_at timestamptz null;

alter table public.surat_jalan
  add column if not exists dicetak_at timestamptz null;

comment on column public.surat_jalan.pdf_dibuat_at is
  'Waktu buat file PDF; null = belum. Buka kunci = set null (pemilik).';

comment on column public.surat_jalan.dicetak_at is
  'Waktu cetak LX310 NCR; null = belum. Buka kunci = set null (pemilik).';
