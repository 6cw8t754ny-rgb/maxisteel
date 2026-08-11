-- Harga satuan per item PO Bahan (untuk analisis harga 1 bulan terakhir).

alter table public.po_bahan_item
  add column if not exists harga_satuan numeric(15, 2) not null default 0
    check (harga_satuan >= 0);

comment on column public.po_bahan_item.harga_satuan is
  'Harga beli per satuan (Rp). Dipakai ringkasan harga termurah 30 hari.';
