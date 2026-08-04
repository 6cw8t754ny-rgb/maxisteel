-- Sementara unlock pelunasan. Jalankan di Supabase SQL Editor.

drop trigger if exists pekerjaan_cegah_undo_pelunasan on public.pekerjaan;

notify pgrst, 'reload schema';
