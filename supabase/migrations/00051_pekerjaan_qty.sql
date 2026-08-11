-- Qty item pekerjaan untuk kolom Jumlah di invoice (harga_jual = harga satuan)

alter table public.pekerjaan
  add column if not exists qty numeric(15, 2) not null default 1
    check (qty > 0);

comment on column public.pekerjaan.qty is
  'Jumlah/qty item. Di invoice: Jumlah × harga_jual (harga satuan) = Jumlah Harga.';
comment on column public.pekerjaan.harga_jual is
  'Harga satuan item. Jumlah keseluruhan baris = qty × harga_jual.';
