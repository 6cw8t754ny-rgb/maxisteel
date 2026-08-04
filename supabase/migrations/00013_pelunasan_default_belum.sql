-- Pastikan pelunasan pembayaran awal selalu Belum.

alter table public.pekerjaan
  alter column pelunasan_pembayaran set default 'belum';
