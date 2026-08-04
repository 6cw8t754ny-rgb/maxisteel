-- WAJIB dijalankan di Supabase SQL Editor agar Pelunasan bisa diganti.
-- https://supabase.com/dashboard/project/numryettgakegfetyiwg/sql/new

create or replace function public.cegah_undo_pelunasan_pembayaran()
returns trigger
language plpgsql
as $$
begin
  return new;
end;
$$;

drop trigger if exists pekerjaan_cegah_undo_pelunasan on public.pekerjaan;

notify pgrst, 'reload schema';
