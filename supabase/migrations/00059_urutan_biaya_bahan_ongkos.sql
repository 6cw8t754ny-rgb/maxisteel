-- Urutan input yang stabil untuk baris bahan & ongkos tukang.
-- created_at sama untuk semua baris dalam satu tempelan Excel, dan id adalah
-- UUID acak, jadi tidak bisa dipakai sebagai urutan input. Kolom `urutan`
-- naik otomatis setiap baris baru. Hanya menambah kolom; isi lain tidak diubah.
begin;

do $$
declare t text;
begin
  foreach t in array array['biaya_bahan_pekerjaan', 'ongkos_tukang_pekerjaan'] loop
    execute format('alter table public.%I add column if not exists urutan bigint', t);

    -- Isi baris lama menurut waktu input, lalu urutan penyimpanan sebagai pembeda.
    execute format(
      'update public.%1$I x set urutan = s.rn
         from (select id, row_number() over (order by created_at, ctid) as rn
                 from public.%1$I) s
        where x.id = s.id and x.urutan is null', t);

    execute format('create sequence if not exists public.%I', t || '_urutan_seq');
    execute format(
      'select setval(%L, coalesce((select max(urutan) from public.%I), 0) + 1, false)',
      'public.' || t || '_urutan_seq', t);
    execute format(
      'alter table public.%I alter column urutan set default nextval(%L)',
      t, 'public.' || t || '_urutan_seq');
    execute format('alter table public.%I alter column urutan set not null', t);
    execute format('alter sequence public.%I owned by public.%I.urutan', t || '_urutan_seq', t);
    execute format(
      'create index if not exists %I on public.%I (pekerjaan_id, urutan)',
      t || '_pekerjaan_urutan_idx', t);
  end loop;
end $$;

-- service_role tetap penuh; anon/authenticated tidak diberi akses.
grant usage, select on sequence public.biaya_bahan_pekerjaan_urutan_seq to service_role;
grant usage, select on sequence public.ongkos_tukang_pekerjaan_urutan_seq to service_role;

commit;
