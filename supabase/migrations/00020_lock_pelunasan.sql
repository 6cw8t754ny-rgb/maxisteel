-- Kunci pelunasan: Belum → Sudah saja, Sudah permanen.

create or replace function public.cegah_undo_pelunasan_pembayaran()
returns trigger
language plpgsql
as $$
begin
  if old.pelunasan_pembayaran = 'sudah' and new.pelunasan_pembayaran = 'belum' then
    raise exception 'Pelunasan pembayaran sudah Sudah dan tidak dapat diubah.';
  end if;

  return new;
end;
$$;

drop trigger if exists pekerjaan_cegah_undo_pelunasan on public.pekerjaan;

create trigger pekerjaan_cegah_undo_pelunasan
  before update of pelunasan_pembayaran on public.pekerjaan
  for each row execute function public.cegah_undo_pelunasan_pembayaran();
