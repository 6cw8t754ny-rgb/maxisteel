-- Fix: child rows (gambar_kerja, pengerjaan_jasa) must be created AFTER pekerjaan insert
-- BEFORE INSERT caused FK violation because parent row did not exist yet.

drop trigger if exists pekerjaan_init_tahap on public.pekerjaan;

create or replace function public.set_tahap_pekerjaan_before_insert()
returns trigger
language plpgsql
as $$
begin
  if new.tipe = 'jasa_bahan' then
    new.tahap_saat_ini = 'gambar_kerja';
  elsif new.tipe = 'jasa' then
    new.tahap_saat_ini = 'pengerjaan';
  end if;
  return new;
end;
$$;

create trigger pekerjaan_set_tahap_before_insert
  before insert on public.pekerjaan
  for each row execute function public.set_tahap_pekerjaan_before_insert();

create or replace function public.init_tahap_pekerjaan_after_insert()
returns trigger
language plpgsql
as $$
begin
  if new.tipe = 'jasa_bahan' then
    insert into public.gambar_kerja (pekerjaan_id, persentase)
    values (new.id, 0)
    on conflict (pekerjaan_id) do nothing;
  elsif new.tipe = 'jasa' then
    insert into public.pengerjaan_jasa (pekerjaan_id, persentase)
    values (new.id, 0)
    on conflict (pekerjaan_id) do nothing;
  end if;

  insert into public.riwayat_tahap (pekerjaan_id, ke_tahap, persentase, catatan)
  values (new.id, new.tahap_saat_ini, 0, 'Pekerjaan dibuat');

  return new;
end;
$$;

create trigger pekerjaan_init_tahap_after_insert
  after insert on public.pekerjaan
  for each row execute function public.init_tahap_pekerjaan_after_insert();

-- Backfill pekerjaan yang sudah ada tapi belum punya tahap child
insert into public.gambar_kerja (pekerjaan_id, persentase)
select p.id, 0
from public.pekerjaan p
where p.tipe = 'jasa_bahan'
  and not exists (
    select 1 from public.gambar_kerja g where g.pekerjaan_id = p.id
  );

insert into public.pengerjaan_jasa (pekerjaan_id, persentase)
select p.id, 0
from public.pekerjaan p
where p.tipe = 'jasa'
  and not exists (
    select 1 from public.pengerjaan_jasa pj where pj.pekerjaan_id = p.id
  );
