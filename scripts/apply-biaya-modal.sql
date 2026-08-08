-- Mirror of supabase/migrations/00030_biaya_modal_pekerjaan.sql
-- Stok / harga bahan + ongkos tukang per item pekerjaan (untuk hitung modal).

-- ─── Enum status bahan ───────────────────────────────────────────────────────
do $$ begin
  create type public.status_biaya_bahan as enum ('rencana', 'dibeli');
exception when duplicate_object then null;
end $$;

grant usage on type public.status_biaya_bahan to anon, authenticated, service_role;

-- ─── Biaya bahan per item pekerjaan ──────────────────────────────────────────
create table if not exists public.biaya_bahan_pekerjaan (
  id uuid primary key default gen_random_uuid(),
  pekerjaan_id uuid not null references public.pekerjaan (id) on delete cascade,
  nama_barang text not null default '',
  qty numeric(15, 2) not null default 0 check (qty >= 0),
  satuan text not null default 'pcs',
  harga_rencana numeric(15, 2) not null default 0 check (harga_rencana >= 0),
  harga_beli numeric(15, 2) not null default 0 check (harga_beli >= 0),
  status public.status_biaya_bahan not null default 'rencana',
  tanggal_beli date,
  keterangan text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists biaya_bahan_pekerjaan_pekerjaan_id_idx
  on public.biaya_bahan_pekerjaan (pekerjaan_id);

-- ─── Ongkos tukang per item pekerjaan ────────────────────────────────────────
create table if not exists public.ongkos_tukang_pekerjaan (
  id uuid primary key default gen_random_uuid(),
  pekerjaan_id uuid not null references public.pekerjaan (id) on delete cascade,
  uraian text not null default '',
  jumlah numeric(15, 2) not null default 0 check (jumlah >= 0),
  keterangan text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ongkos_tukang_pekerjaan_pekerjaan_id_idx
  on public.ongkos_tukang_pekerjaan (pekerjaan_id);

-- ─── RLS ─────────────────────────────────────────────────────────────────────
alter table public.biaya_bahan_pekerjaan enable row level security;
alter table public.ongkos_tukang_pekerjaan enable row level security;

drop policy if exists "dev_all_biaya_bahan_pekerjaan" on public.biaya_bahan_pekerjaan;
create policy "dev_all_biaya_bahan_pekerjaan" on public.biaya_bahan_pekerjaan
  for all using (true) with check (true);

drop policy if exists "dev_all_ongkos_tukang_pekerjaan" on public.ongkos_tukang_pekerjaan;
create policy "dev_all_ongkos_tukang_pekerjaan" on public.ongkos_tukang_pekerjaan
  for all using (true) with check (true);

grant select, insert, update, delete on public.biaya_bahan_pekerjaan to anon, authenticated, service_role;
grant select, insert, update, delete on public.ongkos_tukang_pekerjaan to anon, authenticated, service_role;
