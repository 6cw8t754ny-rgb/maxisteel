-- Stok bahan gudang (fase 1): master + mutasi masuk/keluar
-- Salinan dari supabase/migrations/00052_stok_bahan.sql

do $$ begin
  create type public.jenis_stok_mutasi as enum ('masuk', 'keluar');
exception when duplicate_object then null;
end $$;

grant usage on type public.jenis_stok_mutasi to anon, authenticated, service_role;

create table if not exists public.bahan_master (
  id uuid primary key default gen_random_uuid(),
  nama text not null,
  ukuran text not null default '',
  satuan text not null default 'pcs',
  stok_min numeric(15, 2) not null default 0 check (stok_min >= 0),
  harga_acuan numeric(15, 2) not null default 0 check (harga_acuan >= 0),
  aktif boolean not null default true,
  keterangan text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references public.app_user (id),
  updated_by uuid references public.app_user (id)
);

comment on table public.bahan_master is
  'Katalog bahan gudang. Saldo stok dihitung dari stok_mutasi, bukan kolom di sini.';
comment on column public.bahan_master.stok_min is
  'Ambang menipis — qty tersedia di bawah ini = status Menipis.';
comment on column public.bahan_master.harga_acuan is
  'Harga estimasi untuk nilai stok (boleh diisi dari harga beli terakhir).';

create unique index if not exists bahan_master_nama_ukuran_uidx
  on public.bahan_master (lower(trim(nama)), lower(trim(ukuran)));

create index if not exists bahan_master_aktif_idx
  on public.bahan_master (aktif);

create table if not exists public.stok_mutasi (
  id uuid primary key default gen_random_uuid(),
  bahan_id uuid not null references public.bahan_master (id) on delete restrict,
  jenis public.jenis_stok_mutasi not null,
  qty numeric(15, 2) not null check (qty > 0),
  tanggal date not null default (timezone('Asia/Jakarta', now()))::date,
  keterangan text not null default '',
  created_at timestamptz not null default now(),
  created_by uuid references public.app_user (id)
);

comment on table public.stok_mutasi is
  'Mutasi stok masuk/keluar. Saldo = Σ masuk − Σ keluar per bahan.';

create index if not exists stok_mutasi_bahan_id_idx
  on public.stok_mutasi (bahan_id);

create index if not exists stok_mutasi_tanggal_idx
  on public.stok_mutasi (tanggal desc);

alter table public.bahan_master enable row level security;
alter table public.stok_mutasi enable row level security;

drop policy if exists "dev_all_bahan_master" on public.bahan_master;
create policy "dev_all_bahan_master" on public.bahan_master
  for all using (true) with check (true);

drop policy if exists "dev_all_stok_mutasi" on public.stok_mutasi;
create policy "dev_all_stok_mutasi" on public.stok_mutasi
  for all using (true) with check (true);

grant select, insert, update, delete on public.bahan_master to anon, authenticated, service_role;
grant select, insert, update, delete on public.stok_mutasi to anon, authenticated, service_role;
