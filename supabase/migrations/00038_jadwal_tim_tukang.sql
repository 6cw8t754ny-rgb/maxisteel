-- Tim tukang + field jadwal di pekerjaan (Gantt perakitan→finishing)

create table if not exists public.tim_tukang (
  id uuid primary key default gen_random_uuid(),
  nama text not null,
  aktif boolean not null default true,
  urutan integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists tim_tukang_aktif_urutan_idx
  on public.tim_tukang (aktif, urutan);

alter table public.pekerjaan
  add column if not exists tim_tukang_id uuid references public.tim_tukang (id) on delete set null;

alter table public.pekerjaan
  add column if not exists estimasi_hari_perakitan integer not null default 3;

alter table public.pekerjaan
  add column if not exists estimasi_hari_pemasangan integer not null default 2;

alter table public.pekerjaan
  add column if not exists estimasi_hari_finishing integer not null default 1;

alter table public.pekerjaan
  add column if not exists mulai_rencana date null;

alter table public.pekerjaan
  add column if not exists selesai_rencana date null;

alter table public.pekerjaan
  add column if not exists jadwal_siap_at timestamptz null;

comment on column public.pekerjaan.jadwal_siap_at is
  'Waktu masuk antrian jadwal (biasanya saat gambar_kerja lengkap).';
comment on column public.pekerjaan.mulai_rencana is
  'Rencana mulai blok perakitan→finishing.';
comment on column public.pekerjaan.selesai_rencana is
  'Rencana selesai blok perakitan→finishing.';

alter table public.tim_tukang enable row level security;

drop policy if exists "dev_all_tim_tukang" on public.tim_tukang;
create policy "dev_all_tim_tukang" on public.tim_tukang
  for all using (true) with check (true);

grant select, insert, update, delete on public.tim_tukang
  to anon, authenticated, service_role;

-- Seed 2 tim default bila belum ada
insert into public.tim_tukang (nama, aktif, urutan)
select v.nama, true, v.urutan
from (values ('Tim 1', 1), ('Tim 2', 2)) as v(nama, urutan)
where not exists (select 1 from public.tim_tukang limit 1);
