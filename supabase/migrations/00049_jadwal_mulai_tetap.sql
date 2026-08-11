-- Soft pin tanggal mulai Las / Finishing (tidak mulai sebelum tanggal ini)

alter table public.pekerjaan
  add column if not exists mulai_las_tetap date null;

alter table public.pekerjaan
  add column if not exists mulai_finishing_tetap date null;

comment on column public.pekerjaan.mulai_las_tetap is
  'Soft pin: fase Las tidak mulai sebelum tanggal ini (bisa digeser jika tim sibuk).';
comment on column public.pekerjaan.mulai_finishing_tetap is
  'Soft pin: fase Finishing/Jasa tidak mulai sebelum tanggal ini (bisa digeser jika tim sibuk).';
