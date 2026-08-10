-- Hapus rincian harga jual (uraian/jumlah). Harga jual kembali ke kolom pekerjaan.harga_jual saja.

drop trigger if exists item_harga_jual_sync on public.item_harga_jual_pekerjaan;
drop function if exists public.sync_harga_jual_dari_item();
drop table if exists public.item_harga_jual_pekerjaan;
