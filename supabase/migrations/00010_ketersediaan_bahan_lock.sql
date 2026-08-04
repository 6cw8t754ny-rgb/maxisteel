-- Ketersediaan bahan: default Belum, tidak boleh diubah kembali setelah Sudah.

create or replace function public.cegah_undo_ketersediaan_bahan()
returns trigger
language plpgsql
as $$
begin
  if old.ketersediaan_bahan = 'sudah' and new.ketersediaan_bahan = 'belum' then
    raise exception 'Ketersediaan bahan sudah Sudah dan tidak dapat diubah.';
  end if;
  return new;
end;
$$;

drop trigger if exists pekerjaan_cegah_undo_ketersediaan on public.pekerjaan;

create trigger pekerjaan_cegah_undo_ketersediaan
  before update of ketersediaan_bahan on public.pekerjaan
  for each row execute function public.cegah_undo_ketersediaan_bahan();
