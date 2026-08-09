-- Ongkos tukang: status RAB (rencana) atau Aktual (dibeli), sama enum bahan.

alter table public.ongkos_tukang_pekerjaan
  add column if not exists status public.status_biaya_bahan not null default 'rencana';

comment on column public.ongkos_tukang_pekerjaan.status is
  'rencana = RAB, dibeli = Aktual';

create index if not exists ongkos_tukang_pekerjaan_status_idx
  on public.ongkos_tukang_pekerjaan (status);
