-- Ukuran manual per item surat jalan (terpisah dari nama item / uraian)
alter table public.surat_jalan_item
  add column if not exists ukuran text not null default '';

comment on column public.surat_jalan_item.uraian is
  'Nama item / nama barang (diisi manual).';
comment on column public.surat_jalan_item.ukuran is
  'Ukuran item (diisi manual).';
