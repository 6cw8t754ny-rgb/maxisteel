-- Semua tahap Jasa+Bahan (gambar_kerja, perakitan, pemasangan, finishing)
-- dibuat sekaligus dengan status menunggu. Hapus validasi urutan perakitan.

drop trigger if exists perakitan_require_gambar_kerja_100 on public.perakitan;

create or replace function public.init_tahap_pekerjaan_after_insert()
returns trigger
language plpgsql
as $$
begin
  if new.tipe = 'jasa_bahan' then
    insert into public.gambar_kerja (pekerjaan_id, persentase)
    values (new.id, 0)
    on conflict (pekerjaan_id) do nothing;

    insert into public.perakitan (pekerjaan_id, tipe, persentase)
    values (new.id, 'workshop', 0)
    on conflict (pekerjaan_id) do nothing;

    insert into public.pemasangan (pekerjaan_id, persentase)
    values (new.id, 0)
    on conflict (pekerjaan_id) do nothing;

    insert into public.finishing (pekerjaan_id, persentase)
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

-- Backfill tahap yang belum ada
insert into public.perakitan (pekerjaan_id, tipe, persentase)
select p.id, 'workshop', 0
from public.pekerjaan p
where p.tipe = 'jasa_bahan'
  and not exists (
    select 1 from public.perakitan pr where pr.pekerjaan_id = p.id
  );

insert into public.pemasangan (pekerjaan_id, persentase)
select p.id, 0
from public.pekerjaan p
where p.tipe = 'jasa_bahan'
  and not exists (
    select 1 from public.pemasangan pm where pm.pekerjaan_id = p.id
  );

insert into public.finishing (pekerjaan_id, persentase)
select p.id, 0
from public.pekerjaan p
where p.tipe = 'jasa_bahan'
  and not exists (
    select 1 from public.finishing fn where fn.pekerjaan_id = p.id
  );
