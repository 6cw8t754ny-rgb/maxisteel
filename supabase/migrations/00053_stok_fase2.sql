-- Stok fase 2: tautan mutasi ke PO/Aktual + flag dari_gudang

do $$ begin
  create type public.sumber_stok_mutasi as enum ('awal', 'po', 'aktual', 'manual');
exception when duplicate_object then null;
end $$;

grant usage on type public.sumber_stok_mutasi to anon, authenticated, service_role;

alter table public.stok_mutasi
  add column if not exists sumber public.sumber_stok_mutasi not null default 'manual';

alter table public.stok_mutasi
  add column if not exists po_bahan_id uuid references public.po_bahan (id) on delete set null;

alter table public.stok_mutasi
  add column if not exists po_bahan_item_id uuid references public.po_bahan_item (id) on delete cascade;

alter table public.stok_mutasi
  add column if not exists biaya_bahan_id uuid references public.biaya_bahan_pekerjaan (id) on delete cascade;

comment on column public.stok_mutasi.sumber is
  'asal mutasi: awal (saat tambah master), po (PO diterima), aktual (dari gudang), manual';
comment on column public.stok_mutasi.po_bahan_item_id is
  'Satu item PO → paling banyak satu mutasi masuk.';
comment on column public.stok_mutasi.biaya_bahan_id is
  'Satu baris Aktual dari gudang → paling banyak satu mutasi keluar.';

update public.stok_mutasi
set sumber = 'awal'
where sumber = 'manual' and lower(trim(keterangan)) = 'stok awal';

create unique index if not exists stok_mutasi_po_item_uidx
  on public.stok_mutasi (po_bahan_item_id)
  where po_bahan_item_id is not null;

create unique index if not exists stok_mutasi_biaya_bahan_uidx
  on public.stok_mutasi (biaya_bahan_id)
  where biaya_bahan_id is not null;

create index if not exists stok_mutasi_po_bahan_id_idx
  on public.stok_mutasi (po_bahan_id);

create index if not exists stok_mutasi_sumber_idx
  on public.stok_mutasi (sumber);

alter table public.biaya_bahan_pekerjaan
  add column if not exists dari_gudang boolean not null default false;

comment on column public.biaya_bahan_pekerjaan.dari_gudang is
  'true = Aktual mengambil qty dari stok gudang (mutasi keluar). Default false = beli langsung.';
