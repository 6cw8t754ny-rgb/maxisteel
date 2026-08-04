-- Ketersediaan bahan untuk pekerjaan Jasa + Bahan

create type public.ketersediaan_bahan as enum ('belum', 'sudah');

alter table public.pekerjaan
  add column if not exists ketersediaan_bahan public.ketersediaan_bahan not null default 'belum';

grant usage on type public.ketersediaan_bahan to anon, authenticated, service_role;
