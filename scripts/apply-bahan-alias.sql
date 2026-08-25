-- Alias sebutan bahan → bahan_master resmi (hindari duplikat nama)

create table if not exists public.bahan_alias (
  id uuid primary key default gen_random_uuid(),
  bahan_id uuid not null references public.bahan_master (id) on delete cascade,
  alias text not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.app_user (id) on delete set null
);

comment on table public.bahan_alias is
  'Sebutan alternatif untuk bahan master. Cocokkan saat ketik/PO/Aktual/stok awal.';

create unique index if not exists bahan_alias_alias_uidx
  on public.bahan_alias (lower(trim(alias)));

create index if not exists bahan_alias_bahan_id_idx
  on public.bahan_alias (bahan_id);

alter table public.bahan_alias enable row level security;

drop policy if exists "dev_all_bahan_alias" on public.bahan_alias;
create policy "dev_all_bahan_alias" on public.bahan_alias
  for all using (true) with check (true);

grant select, insert, update, delete on public.bahan_alias
  to anon, authenticated, service_role;
