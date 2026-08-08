-- Harga jual per item pekerjaan; nilai_total penawaran = Σ harga_jual.

alter table public.pekerjaan
  add column if not exists harga_jual numeric not null default 0;

comment on column public.pekerjaan.harga_jual is
  'Harga jual item; dijumlahkan ke penawaran.nilai_total';

-- Backfill: simpan nilai_total lama ke item pertama bila semua harga_jual masih 0.
with first_item as (
  select distinct on (penawaran_id) id, penawaran_id
  from public.pekerjaan
  where penawaran_id is not null
  order by penawaran_id, created_at asc
),
sums as (
  select penawaran_id, coalesce(sum(harga_jual), 0) as total_jual
  from public.pekerjaan
  where penawaran_id is not null
  group by penawaran_id
)
update public.pekerjaan p
set harga_jual = pn.nilai_total
from first_item fi
join public.penawaran pn on pn.id = fi.penawaran_id
join sums s on s.penawaran_id = fi.penawaran_id
where p.id = fi.id
  and s.total_jual = 0
  and coalesce(pn.nilai_total, 0) > 0;

create or replace function public.sync_nilai_total_dari_pekerjaan()
returns trigger
language plpgsql
as $$
declare
  v_ids uuid[];
  v_id uuid;
begin
  if tg_op = 'DELETE' then
    v_ids := array[old.penawaran_id];
  elsif tg_op = 'UPDATE' then
    v_ids := array[new.penawaran_id, old.penawaran_id];
  else
    v_ids := array[new.penawaran_id];
  end if;

  foreach v_id in array v_ids loop
    if v_id is null then
      continue;
    end if;
    update public.penawaran
    set nilai_total = coalesce(
      (select sum(harga_jual) from public.pekerjaan where penawaran_id = v_id),
      0
    )
    where id = v_id;
  end loop;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sync_nilai_total_pekerjaan on public.pekerjaan;
create trigger trg_sync_nilai_total_pekerjaan
after insert or delete or update of harga_jual, penawaran_id
on public.pekerjaan
for each row
execute function public.sync_nilai_total_dari_pekerjaan();

-- Pastikan semua penawaran selaras setelah backfill.
update public.penawaran pn
set nilai_total = coalesce(
  (select sum(p.harga_jual) from public.pekerjaan p where p.penawaran_id = pn.id),
  0
);
