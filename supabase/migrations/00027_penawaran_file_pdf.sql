-- File PDF penawaran (ganti peran keterangan di UI)

alter table public.penawaran
  add column if not exists file_pdf text not null default '';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'dokumen-penawaran',
  'dokumen-penawaran',
  true,
  10485760, -- 10 MB
  array['application/pdf']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "dev_read_dokumen_penawaran" on storage.objects;
create policy "dev_read_dokumen_penawaran"
  on storage.objects for select
  using (bucket_id = 'dokumen-penawaran');

drop policy if exists "dev_insert_dokumen_penawaran" on storage.objects;
create policy "dev_insert_dokumen_penawaran"
  on storage.objects for insert
  with check (bucket_id = 'dokumen-penawaran');

drop policy if exists "dev_update_dokumen_penawaran" on storage.objects;
create policy "dev_update_dokumen_penawaran"
  on storage.objects for update
  using (bucket_id = 'dokumen-penawaran')
  with check (bucket_id = 'dokumen-penawaran');

drop policy if exists "dev_delete_dokumen_penawaran" on storage.objects;
create policy "dev_delete_dokumen_penawaran"
  on storage.objects for delete
  using (bucket_id = 'dokumen-penawaran');
