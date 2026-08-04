-- Sementara nonaktifkan SEMUA kunci pelunasan di DB.
-- Function dibuat no-op agar aman meskipun trigger masih ada.

create or replace function public.cegah_undo_pelunasan_pembayaran()
returns trigger
language plpgsql
as $$
begin
  -- Sementara tidak mengunci: izinkan Belum ↔ Sudah bebas.
  return new;
end;
$$;

drop trigger if exists pekerjaan_cegah_undo_pelunasan on public.pekerjaan;

-- Pastikan tidak ada trigger lain yang mengunci kolom yang sama.
do $$
declare
  r record;
begin
  for r in
    select tgname
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'pekerjaan'
      and not t.tgisinternal
      and pg_get_triggerdef(t.oid) ilike '%pelunasan_pembayaran%'
      and tgname ilike '%cegah%'
  loop
    execute format('drop trigger if exists %I on public.pekerjaan', r.tgname);
  end loop;
end $$;
