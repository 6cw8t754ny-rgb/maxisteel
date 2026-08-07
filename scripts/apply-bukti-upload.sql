-- Bukti pembayaran: kolom URL foto/screenshot + bucket storage.
-- Salinan dari supabase/migrations/00025_bukti_pembayaran_upload.sql

alter table public.pembayaran_penawaran
  add column if not exists bukti_url text not null default '';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'bukti-pembayaran',
  'bukti-pembayaran',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "dev_read_bukti_pembayaran" on storage.objects;
create policy "dev_read_bukti_pembayaran"
  on storage.objects for select
  using (bucket_id = 'bukti-pembayaran');

drop policy if exists "dev_insert_bukti_pembayaran" on storage.objects;
create policy "dev_insert_bukti_pembayaran"
  on storage.objects for insert
  with check (bucket_id = 'bukti-pembayaran');

drop policy if exists "dev_update_bukti_pembayaran" on storage.objects;
create policy "dev_update_bukti_pembayaran"
  on storage.objects for update
  using (bucket_id = 'bukti-pembayaran')
  with check (bucket_id = 'bukti-pembayaran');

drop policy if exists "dev_delete_bukti_pembayaran" on storage.objects;
create policy "dev_delete_bukti_pembayaran"
  on storage.objects for delete
  using (bucket_id = 'bukti-pembayaran');
