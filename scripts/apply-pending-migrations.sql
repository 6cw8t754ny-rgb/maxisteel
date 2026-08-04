-- Jalankan di Supabase Dashboard → SQL Editor
-- https://supabase.com/dashboard/project/numryettgakegfetyiwg/sql/new

-- 00005 ketersediaan bahan
do $$ begin
  create type public.ketersediaan_bahan as enum ('belum', 'sudah');
exception when duplicate_object then null; end $$;
alter table public.pekerjaan
  add column if not exists ketersediaan_bahan public.ketersediaan_bahan not null default 'belum';

-- 00007 opsi downpayment
do $$ begin
  create type public.opsi_downpayment as enum ('ada', 'tidak');
exception when duplicate_object then null; end $$;
alter table public.pekerjaan
  add column if not exists opsi_downpayment public.opsi_downpayment not null default 'tidak';

-- 00008 pelunasan pembayaran
do $$ begin
  create type public.pelunasan_pembayaran as enum ('belum', 'sudah');
exception when duplicate_object then null; end $$;
alter table public.pekerjaan
  add column if not exists pelunasan_pembayaran public.pelunasan_pembayaran not null default 'belum';

grant usage on type public.ketersediaan_bahan to anon, authenticated, service_role;
grant usage on type public.opsi_downpayment to anon, authenticated, service_role;
grant usage on type public.pelunasan_pembayaran to anon, authenticated, service_role;

-- Refresh PostgREST schema cache
notify pgrst, 'reload schema';
