-- PO Bahan lepas dari penawaran: milik gudang / Stock Inventory saja

alter table public.po_bahan
  drop constraint if exists po_bahan_penawaran_id_fkey;

drop index if exists po_bahan_penawaran_idx;

alter table public.po_bahan
  drop column if exists penawaran_id;

comment on table public.po_bahan is
  'PO pembelian bahan untuk stock inventory (tidak terikat penawaran/proyek).';
