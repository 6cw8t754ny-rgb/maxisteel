-- Downpayment: tidak mempengaruhi persentase, bebas diubah kapan saja (tanpa lock).
-- Pelunasan tetap memerlukan downpayment Ada saat di-set ke Sudah.

create or replace function public.cegah_undo_pelunasan_pembayaran()
returns trigger
language plpgsql
as $$
begin
  if old.pelunasan_pembayaran = 'sudah' and new.pelunasan_pembayaran = 'belum' then
    raise exception 'Pelunasan pembayaran sudah Sudah dan tidak dapat diubah.';
  end if;

  if new.pelunasan_pembayaran = 'sudah' and new.opsi_downpayment <> 'ada' then
    raise exception 'Pelunasan hanya bisa Sudah jika downpayment Ada.';
  end if;

  return new;
end;
$$;

-- Pastikan perubahan opsi_downpayment tidak memicu refresh persentase_total.
drop trigger if exists pekerjaan_sync_persentase_total on public.pekerjaan;

create trigger pekerjaan_sync_persentase_total
  before update of ketersediaan_bahan, pelunasan_pembayaran on public.pekerjaan
  for each row execute function public.refresh_pekerjaan_persentase_from_self();
