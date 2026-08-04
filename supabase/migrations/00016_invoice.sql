-- Invoice per item pekerjaan (Belum / Sudah), antara finishing dan pelunasan.
-- Tidak mempengaruhi persentase_total. Sudah permanen.

do $$ begin
  create type public.opsi_invoice as enum ('belum', 'sudah');
exception when duplicate_object then null;
end $$;

alter table public.pekerjaan
  add column if not exists invoice public.opsi_invoice not null default 'belum';

grant usage on type public.opsi_invoice to anon, authenticated, service_role;

create or replace function public.cegah_undo_invoice()
returns trigger
language plpgsql
as $$
begin
  if old.invoice = 'sudah' and new.invoice = 'belum' then
    raise exception 'Invoice sudah Sudah dan tidak dapat diubah.';
  end if;

  return new;
end;
$$;

drop trigger if exists pekerjaan_cegah_undo_invoice on public.pekerjaan;

create trigger pekerjaan_cegah_undo_invoice
  before update of invoice on public.pekerjaan
  for each row execute function public.cegah_undo_invoice();
