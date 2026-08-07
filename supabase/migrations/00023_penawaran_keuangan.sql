-- Penawaran di antara lokasi dan pekerjaan.
-- DP / cicilan / pelunasan / invoice / surat jalan di level penawaran.

-- ─── Enums ───────────────────────────────────────────────────────────────────
do $$ begin
  create type public.jenis_pembayaran_penawaran as enum ('dp', 'pelunasan');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.status_dokumen as enum ('draft', 'terbit');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.status_surat_jalan as enum ('draft', 'dikirim', 'diterima');
exception when duplicate_object then null;
end $$;

grant usage on type public.jenis_pembayaran_penawaran to anon, authenticated, service_role;
grant usage on type public.status_dokumen to anon, authenticated, service_role;
grant usage on type public.status_surat_jalan to anon, authenticated, service_role;

-- ─── Penawaran ───────────────────────────────────────────────────────────────
create table if not exists public.penawaran (
  id uuid primary key default gen_random_uuid(),
  lokasi_id uuid not null references public.lokasi (id) on delete cascade,
  nomor text not null default '',
  nama text not null,
  tanggal date not null default current_date,
  nilai_total numeric(15, 2) not null default 0 check (nilai_total >= 0),
  target_dp numeric(15, 2) not null default 0 check (target_dp >= 0),
  keterangan text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists penawaran_lokasi_id_idx on public.penawaran (lokasi_id);

-- ─── Ledger pembayaran per penawaran (cicilan DP + pelunasan) ────────────────
create table if not exists public.pembayaran_penawaran (
  id uuid primary key default gen_random_uuid(),
  penawaran_id uuid not null references public.penawaran (id) on delete cascade,
  jenis public.jenis_pembayaran_penawaran not null,
  jumlah numeric(15, 2) not null check (jumlah >= 0),
  tanggal_bayar date not null default current_date,
  nomor_bukti text not null default '',
  keterangan text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists pembayaran_penawaran_penawaran_id_idx
  on public.pembayaran_penawaran (penawaran_id);

-- ─── Invoice per penawaran (1 dokumen utama) ─────────────────────────────────
create table if not exists public.invoice_penawaran (
  id uuid primary key default gen_random_uuid(),
  penawaran_id uuid not null unique references public.penawaran (id) on delete cascade,
  nomor text not null default '',
  tanggal date not null default current_date,
  nilai numeric(15, 2) not null default 0 check (nilai >= 0),
  status public.status_dokumen not null default 'draft',
  keterangan text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists invoice_penawaran_penawaran_id_idx
  on public.invoice_penawaran (penawaran_id);

-- ─── Surat jalan ─────────────────────────────────────────────────────────────
create table if not exists public.surat_jalan (
  id uuid primary key default gen_random_uuid(),
  penawaran_id uuid not null references public.penawaran (id) on delete cascade,
  nomor text not null default '',
  tanggal date not null default current_date,
  pengirim text not null default '',
  penerima text not null default '',
  kendaraan text not null default '',
  status public.status_surat_jalan not null default 'draft',
  keterangan text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists surat_jalan_penawaran_id_idx on public.surat_jalan (penawaran_id);

create table if not exists public.surat_jalan_item (
  id uuid primary key default gen_random_uuid(),
  surat_jalan_id uuid not null references public.surat_jalan (id) on delete cascade,
  pekerjaan_id uuid references public.pekerjaan (id) on delete set null,
  uraian text not null default '',
  qty numeric(15, 2) not null default 1 check (qty >= 0),
  created_at timestamptz not null default now()
);

create index if not exists surat_jalan_item_surat_jalan_id_idx
  on public.surat_jalan_item (surat_jalan_id);

-- ─── Link pekerjaan → penawaran ──────────────────────────────────────────────
alter table public.pekerjaan
  add column if not exists penawaran_id uuid references public.penawaran (id) on delete set null;

create index if not exists pekerjaan_penawaran_id_idx on public.pekerjaan (penawaran_id);

-- Backfill: satu penawaran default per lokasi yang punya pekerjaan / downpayment
insert into public.penawaran (lokasi_id, nomor, nama, tanggal, nilai_total, target_dp, keterangan)
select
  l.id,
  'PNW-DEFAULT',
  'Penawaran awal',
  current_date,
  coalesce((
    select sum(d.jumlah_target) from public.downpayment d where d.lokasi_id = l.id
  ), 0),
  coalesce((
    select sum(d.jumlah_target) from public.downpayment d where d.lokasi_id = l.id
  ), 0),
  'Dibuat otomatis dari data lama'
from public.lokasi l
where (
    exists (select 1 from public.pekerjaan p where p.lokasi_id = l.id)
    or exists (select 1 from public.downpayment d where d.lokasi_id = l.id)
  )
  and not exists (
    select 1 from public.penawaran pn where pn.lokasi_id = l.id and pn.nomor = 'PNW-DEFAULT'
  );

update public.pekerjaan p
set penawaran_id = pn.id
from public.penawaran pn
where pn.lokasi_id = p.lokasi_id
  and pn.nomor = 'PNW-DEFAULT'
  and p.penawaran_id is null;

-- Migrasikan downpayment lama → cicilan DP di penawaran default
insert into public.pembayaran_penawaran (penawaran_id, jenis, jumlah, tanggal_bayar, keterangan)
select
  pn.id,
  'dp'::public.jenis_pembayaran_penawaran,
  d.jumlah,
  d.tanggal_bayar,
  coalesce(nullif(d.keterangan, ''), 'Migrasi dari downpayment lokasi')
from public.downpayment d
join public.penawaran pn on pn.lokasi_id = d.lokasi_id and pn.nomor = 'PNW-DEFAULT'
where d.jumlah > 0
  and not exists (
    select 1
    from public.pembayaran_penawaran pp
    where pp.penawaran_id = pn.id
      and pp.jenis = 'dp'
      and pp.jumlah = d.jumlah
      and pp.tanggal_bayar = d.tanggal_bayar
  );

-- ─── RLS ─────────────────────────────────────────────────────────────────────
alter table public.penawaran enable row level security;
alter table public.pembayaran_penawaran enable row level security;
alter table public.invoice_penawaran enable row level security;
alter table public.surat_jalan enable row level security;
alter table public.surat_jalan_item enable row level security;

drop policy if exists "dev_all_penawaran" on public.penawaran;
create policy "dev_all_penawaran" on public.penawaran for all using (true) with check (true);

drop policy if exists "dev_all_pembayaran_penawaran" on public.pembayaran_penawaran;
create policy "dev_all_pembayaran_penawaran" on public.pembayaran_penawaran for all using (true) with check (true);

drop policy if exists "dev_all_invoice_penawaran" on public.invoice_penawaran;
create policy "dev_all_invoice_penawaran" on public.invoice_penawaran for all using (true) with check (true);

drop policy if exists "dev_all_surat_jalan" on public.surat_jalan;
create policy "dev_all_surat_jalan" on public.surat_jalan for all using (true) with check (true);

drop policy if exists "dev_all_surat_jalan_item" on public.surat_jalan_item;
create policy "dev_all_surat_jalan_item" on public.surat_jalan_item for all using (true) with check (true);

grant select, insert, update, delete on public.penawaran to anon, authenticated, service_role;
grant select, insert, update, delete on public.pembayaran_penawaran to anon, authenticated, service_role;
grant select, insert, update, delete on public.invoice_penawaran to anon, authenticated, service_role;
grant select, insert, update, delete on public.surat_jalan to anon, authenticated, service_role;
grant select, insert, update, delete on public.surat_jalan_item to anon, authenticated, service_role;
