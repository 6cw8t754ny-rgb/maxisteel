-- Ukuran item pekerjaan (muncul di kolom Ukuran invoice)

alter table public.pekerjaan
  add column if not exists ukuran text not null default '';

comment on column public.pekerjaan.ukuran is
  'Ukuran item (opsional). Ditampilkan di kolom Ukuran pada PDF invoice.';
