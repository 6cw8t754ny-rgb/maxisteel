-- Kunci akses langsung ke database dari role anon/authenticated.
-- Setelah ini browser tidak lagi bisa memanggil Supabase langsung dengan
-- anon key; semua akses lewat /supabase-proxy (cek login + role) dan server
-- (service_role). TIDAK mengubah isi tabel — hanya hak akses & policy.
-- Pembatalan: scripts/rollback-00058-kunci-akses-anon.sql

begin;

-- 1. RLS aktif di semua tabel public (app_user, po_bahan, po_bahan_item sebelumnya mati)
do $$
declare r record;
begin
  for r in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', r.tablename);
  end loop;
end $$;

-- 2. Hapus semua policy terbuka (dev_*) di schema public
do $$
declare r record;
begin
  for r in select tablename, policyname from pg_policies where schemaname = 'public' loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- 3. Cabut hak anon & authenticated; service_role tetap penuh
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from anon, authenticated;

alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;

-- 4. Storage: hapus policy terbuka (bucket tetap public untuk URL file lama)
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname like 'dev\_%'
  loop
    execute format('drop policy %I on storage.objects', r.policyname);
  end loop;
end $$;

commit;
