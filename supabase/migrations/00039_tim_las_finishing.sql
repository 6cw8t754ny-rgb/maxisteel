-- Team Las vs Team Finishing + jadwal dua fase di pekerjaan

do $$ begin
  create type public.jenis_tim_tukang as enum ('las', 'finishing');
exception
  when duplicate_object then null;
end $$;

alter table public.tim_tukang
  add column if not exists jenis public.jenis_tim_tukang;

-- Backfill: Tim 1 / nama mengandung finishing → finishing, sisanya las
update public.tim_tukang
set jenis = case
  when lower(nama) like '%finish%' then 'finishing'::public.jenis_tim_tukang
  when urutan = 2 and (select count(*) from public.tim_tukang) = 2
    then 'finishing'::public.jenis_tim_tukang
  else 'las'::public.jenis_tim_tukang
end
where jenis is null;

alter table public.tim_tukang
  alter column jenis set default 'las'::public.jenis_tim_tukang;

alter table public.tim_tukang
  alter column jenis set not null;

-- Rename seed default names bila masih Tim 1 / Tim 2
update public.tim_tukang set nama = 'Team Las 1'
where nama in ('Tim 1', 'Team Las') and jenis = 'las'
  and not exists (
    select 1 from public.tim_tukang t2 where t2.nama = 'Team Las 1' and t2.id <> tim_tukang.id
  );

update public.tim_tukang set nama = 'Team Finishing 1'
where nama in ('Tim 2', 'Team Finishing') and jenis = 'finishing'
  and not exists (
    select 1 from public.tim_tukang t2 where t2.nama = 'Team Finishing 1' and t2.id <> tim_tukang.id
  );

-- Pastikan minimal 1 las + 1 finishing
insert into public.tim_tukang (nama, aktif, urutan, jenis)
select 'Team Las 1', true, 1, 'las'::public.jenis_tim_tukang
where not exists (select 1 from public.tim_tukang where jenis = 'las');

insert into public.tim_tukang (nama, aktif, urutan, jenis)
select 'Team Finishing 1', true, 1, 'finishing'::public.jenis_tim_tukang
where not exists (select 1 from public.tim_tukang where jenis = 'finishing');

alter table public.pekerjaan
  add column if not exists tim_las_id uuid references public.tim_tukang (id) on delete set null;

alter table public.pekerjaan
  add column if not exists tim_finishing_id uuid references public.tim_tukang (id) on delete set null;

alter table public.pekerjaan
  add column if not exists mulai_las date null;

alter table public.pekerjaan
  add column if not exists selesai_las date null;

alter table public.pekerjaan
  add column if not exists mulai_finishing date null;

alter table public.pekerjaan
  add column if not exists selesai_finishing date null;

-- Migrasi dari kolom lama bila ada nilai
update public.pekerjaan
set
  tim_las_id = coalesce(tim_las_id, tim_tukang_id),
  mulai_las = coalesce(mulai_las, mulai_rencana),
  selesai_las = coalesce(selesai_las, selesai_rencana),
  mulai_rencana = coalesce(mulai_rencana, mulai_las),
  selesai_rencana = coalesce(selesai_rencana, selesai_finishing, selesai_las)
where tim_tukang_id is not null
   or mulai_rencana is not null;

comment on column public.tim_tukang.jenis is
  'las = perakitan+pemasangan; finishing = finishing saja';
comment on column public.pekerjaan.tim_las_id is
  'Team Las yang di-assign untuk fase perakitan+pemasangan';
comment on column public.pekerjaan.tim_finishing_id is
  'Team Finishing yang di-assign untuk fase finishing';

create index if not exists tim_tukang_jenis_aktif_urutan_idx
  on public.tim_tukang (jenis, aktif, urutan);
