alter table public.stok_mutasi
  add column if not exists harga_satuan numeric(15, 2) not null default 0
    check (harga_satuan >= 0);
