-- Nilai penawaran diisi manual; tidak lagi di-overwrite dari Σ harga_jual.

drop trigger if exists trg_sync_nilai_total_pekerjaan on public.pekerjaan;

comment on column public.penawaran.nilai_total is
  'Nilai kontrak penawaran (diisi manual). Harga jual item independen.';

comment on column public.pekerjaan.harga_jual is
  'Harga jual item (opsional / internal). Tidak menimpa penawaran.nilai_total.';
