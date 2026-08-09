-- Kop surat invoice (global) + kunci cetak sekali per invoice.

create table if not exists public.pengaturan_dokumen (
  id smallint primary key default 1 check (id = 1),
  kop_invoice_url text not null default '',
  updated_at timestamptz not null default now()
);

insert into public.pengaturan_dokumen (id, kop_invoice_url)
values (1, '')
on conflict (id) do nothing;

alter table public.invoice_penawaran
  add column if not exists dicetak_at timestamptz null;

comment on column public.invoice_penawaran.dicetak_at is
  'Waktu cetak & kunci; null = belum dicetak. Buka kunci = set null (pemilik).';

alter table public.pengaturan_dokumen enable row level security;

drop policy if exists "dev_all_pengaturan_dokumen" on public.pengaturan_dokumen;
create policy "dev_all_pengaturan_dokumen" on public.pengaturan_dokumen
  for all using (true) with check (true);

grant select, insert, update, delete on public.pengaturan_dokumen
  to anon, authenticated, service_role;

-- Reuse bucket dokumen-penawaran untuk file kop (path: kop/invoice-kop.pdf)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'dokumen-penawaran',
  'dokumen-penawaran',
  true,
  10485760,
  array['application/pdf']::text[]
)
on conflict (id) do nothing;
