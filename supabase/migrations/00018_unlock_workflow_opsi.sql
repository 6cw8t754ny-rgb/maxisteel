-- Sementara nonaktifkan kunci undo dari ketersediaan bahan sampai pelunasan.

drop trigger if exists pekerjaan_cegah_undo_ketersediaan on public.pekerjaan;
drop trigger if exists pekerjaan_cegah_undo_invoice on public.pekerjaan;
drop trigger if exists pekerjaan_cegah_undo_pelunasan on public.pekerjaan;
