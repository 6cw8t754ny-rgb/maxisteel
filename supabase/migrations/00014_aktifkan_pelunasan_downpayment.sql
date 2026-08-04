-- Aktifkan pelunasan Sudah tanpa syarat downpayment Ada.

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
