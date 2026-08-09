-- Sembunyikan penawaran dari dashboard Produksi saja (data penawaran tetap utuh).
alter table public.penawaran
  add column if not exists produksi_disembunyikan boolean not null default false;

comment on column public.penawaran.produksi_disembunyikan is
  'true = tidak tampil di /produksi; penawaran & keuangan tetap ada';
