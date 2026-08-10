-- Multi-user: app_user + audit columns created_by / updated_by

create extension if not exists pgcrypto;

do $$ begin
  create type public.app_user_role as enum (
    'pimpinan',
    'supervisor',
    'admin',
    'drafter'
  );
exception
  when duplicate_object then null;
end $$;

create table if not exists public.app_user (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  display_name text not null,
  password_hash text not null,
  role public.app_user_role not null,
  aktif boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists app_user_role_idx on public.app_user (role);

-- Audit helpers: add created_by / updated_by if missing
do $$
declare
  t text;
begin
  foreach t in array array[
    'kontraktor',
    'lokasi',
    'penawaran',
    'pekerjaan',
    'pembayaran_penawaran',
    'invoice_penawaran',
    'surat_jalan',
    'biaya_bahan_pekerjaan',
    'ongkos_tukang_pekerjaan',
    'gambar_kerja',
    'perakitan',
    'pemasangan',
    'finishing',
    'pengerjaan_jasa'
  ]
  loop
    if exists (
      select 1 from information_schema.tables
      where table_schema = 'public' and table_name = t
    ) then
      execute format(
        'alter table public.%I add column if not exists created_by uuid references public.app_user(id)',
        t
      );
      execute format(
        'alter table public.%I add column if not exists updated_by uuid references public.app_user(id)',
        t
      );
    end if;
  end loop;
end $$;
