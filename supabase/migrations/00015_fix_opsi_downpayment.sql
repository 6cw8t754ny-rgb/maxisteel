-- Pastikan kolom opsi_downpayment ada dan dapat diupdate.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'opsi_downpayment') then
    create type public.opsi_downpayment as enum ('ada', 'tidak');
    grant usage on type public.opsi_downpayment to anon, authenticated, service_role;
  end if;
end $$;

alter table public.pekerjaan
  add column if not exists opsi_downpayment public.opsi_downpayment not null default 'tidak';

grant usage on type public.opsi_downpayment to anon, authenticated, service_role;
