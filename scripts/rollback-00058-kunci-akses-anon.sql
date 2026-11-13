-- Mengembalikan akses terbuka lama (TIDAK AMAN). Hanya untuk darurat.
begin;
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
alter default privileges in schema public grant usage, select on sequences to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
do $$
declare r record;
begin
  for r in select tablename from pg_tables where schemaname = 'public' loop
    execute format('create policy %I on public.%I for all using (true) with check (true)', 'dev_all_' || r.tablename, r.tablename);
  end loop;
end $$;
do $$
declare b text;
begin
  foreach b in array array['bukti-pembayaran','dokumen-penawaran'] loop
    execute format('create policy %I on storage.objects for select using (bucket_id = %L)', 'dev_read_' || replace(b,'-','_'), b);
    execute format('create policy %I on storage.objects for insert with check (bucket_id = %L)', 'dev_insert_' || replace(b,'-','_'), b);
    execute format('create policy %I on storage.objects for update using (bucket_id = %L) with check (bucket_id = %L)', 'dev_update_' || replace(b,'-','_'), b, b);
    execute format('create policy %I on storage.objects for delete using (bucket_id = %L)', 'dev_delete_' || replace(b,'-','_'), b);
  end loop;
end $$;
commit;
