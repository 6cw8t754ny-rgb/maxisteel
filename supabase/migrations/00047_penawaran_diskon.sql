-- Diskon penawaran: Jumlah harga − Diskon = Total (nilai_total).
-- nilai_total tetap acuan DP / cicilan / pelunasan / invoice.

alter table public.penawaran
  add column if not exists jumlah_harga numeric(15, 2) not null default 0
    check (jumlah_harga >= 0);

alter table public.penawaran
  add column if not exists diskon numeric(15, 2) not null default 0
    check (diskon >= 0);

comment on column public.penawaran.jumlah_harga is
  'Jumlah harga sebelum diskon.';

comment on column public.penawaran.diskon is
  'Nominal diskon. Total = Jumlah harga − Diskon.';

comment on column public.penawaran.nilai_total is
  'Total setelah diskon (acuan keuangan). Diisi otomatis dari Jumlah harga − Diskon.';

-- Backfill data lama: anggap nilai_total = Jumlah harga, diskon 0
update public.penawaran
set jumlah_harga = nilai_total
where coalesce(jumlah_harga, 0) = 0
  and coalesce(nilai_total, 0) > 0;

create or replace function public.sync_nilai_total_dari_diskon()
returns trigger
language plpgsql
as $$
begin
  if new.jumlah_harga is null then
    new.jumlah_harga := 0;
  end if;
  if new.diskon is null then
    new.diskon := 0;
  end if;

  -- Insert lama yang hanya mengisi nilai_total
  if tg_op = 'INSERT'
     and coalesce(new.jumlah_harga, 0) = 0
     and coalesce(new.nilai_total, 0) > 0 then
    new.jumlah_harga := new.nilai_total;
  end if;

  if new.diskon > new.jumlah_harga then
    raise exception 'Diskon % tidak boleh melebihi Jumlah harga %',
      new.diskon, new.jumlah_harga
      using errcode = '23514';
  end if;

  new.nilai_total := greatest(0, new.jumlah_harga - new.diskon);
  return new;
end;
$$;

drop trigger if exists trg_sync_nilai_total_dari_diskon on public.penawaran;
create trigger trg_sync_nilai_total_dari_diskon
  before insert or update of jumlah_harga, diskon
  on public.penawaran
  for each row
  execute function public.sync_nilai_total_dari_diskon();
