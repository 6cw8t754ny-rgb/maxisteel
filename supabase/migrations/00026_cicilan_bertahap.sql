-- Tambah jenis pembayaran: cicilan_bertahap

alter type public.jenis_pembayaran_penawaran add value if not exists 'cicilan_bertahap';
