-- Harga satuan pada mutasi (untuk nilai stok / rata-rata tertimbang)

alter table public.stok_mutasi
  add column if not exists harga_satuan numeric(15, 2) not null default 0
    check (harga_satuan >= 0);

comment on column public.stok_mutasi.harga_satuan is
  'Harga beli per unit saat masuk (dari PO / stok awal). Dipakai hitung harga_acuan rata-rata.';
