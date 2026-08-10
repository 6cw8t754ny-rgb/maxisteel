-- Rincian harga jual per item pekerjaan; pekerjaan.harga_jual = Σ jumlah.

create table if not exists public.item_harga_jual_pekerjaan (
  id uuid primary key default gen_random_uuid(),
  pekerjaan_id uuid not null references public.pekerjaan (id) on delete cascade,
  uraian text not null default '',
  jumlah numeric(15, 2) not null default 0 check (jumlah >= 0),
  urutan integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists item_harga_jual_pekerjaan_pekerjaan_id_idx
  on public.item_harga_jual_pekerjaan (pekerjaan_id);

comment on table public.item_harga_jual_pekerjaan is
  'Rincian harga jual item pekerjaan; total disimpan di pekerjaan.harga_jual.';

create or replace function public.sync_harga_jual_dari_item()
returns trigger
language plpgsql
as $$
declare
  v_pekerjaan_id uuid;
  v_total numeric;
begin
  v_pekerjaan_id := coalesce(new.pekerjaan_id, old.pekerjaan_id);
  if v_pekerjaan_id is null then
    return coalesce(new, old);
  end if;

  select coalesce(sum(jumlah), 0)
  into v_total
  from public.item_harga_jual_pekerjaan
  where pekerjaan_id = v_pekerjaan_id;

  update public.pekerjaan
  set harga_jual = v_total,
      updated_at = now()
  where id = v_pekerjaan_id;

  return coalesce(new, old);
end;
$$;

drop trigger if exists item_harga_jual_sync on public.item_harga_jual_pekerjaan;
create trigger item_harga_jual_sync
  after insert or update of jumlah, pekerjaan_id or delete
  on public.item_harga_jual_pekerjaan
  for each row execute function public.sync_harga_jual_dari_item();

-- Backfill: harga_jual yang sudah ada → satu baris rincian (hindari dobel).
insert into public.item_harga_jual_pekerjaan (pekerjaan_id, uraian, jumlah, urutan)
select p.id, 'Harga jual', p.harga_jual, 0
from public.pekerjaan p
where coalesce(p.harga_jual, 0) > 0
  and not exists (
    select 1 from public.item_harga_jual_pekerjaan i where i.pekerjaan_id = p.id
  );

alter table public.item_harga_jual_pekerjaan enable row level security;

drop policy if exists "dev_all_item_harga_jual_pekerjaan" on public.item_harga_jual_pekerjaan;
create policy "dev_all_item_harga_jual_pekerjaan" on public.item_harga_jual_pekerjaan
  for all using (true) with check (true);

grant select, insert, update, delete on public.item_harga_jual_pekerjaan
  to anon, authenticated, service_role;
