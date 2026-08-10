-- Invoice: sumber penawaran / surat jalan + kunci buat PDF sekali.

do $$ begin
  create type public.sumber_invoice as enum ('penawaran', 'surat_jalan');
exception when duplicate_object then null;
end $$;

grant usage on type public.sumber_invoice to anon, authenticated, service_role;

alter table public.invoice_penawaran
  add column if not exists sumber public.sumber_invoice not null default 'penawaran';

alter table public.invoice_penawaran
  add column if not exists surat_jalan_id uuid null
    references public.surat_jalan (id) on delete set null;

alter table public.invoice_penawaran
  add column if not exists pdf_dibuat_at timestamptz null;

comment on column public.invoice_penawaran.sumber is
  'penawaran = isi dari seluruh item penawaran; surat_jalan = isi dari item SJ terpilih';
comment on column public.invoice_penawaran.pdf_dibuat_at is
  'Waktu file PDF dibuat/diunduh sekali; null = belum. Buka kunci = set null (pemilik).';

create index if not exists invoice_penawaran_surat_jalan_id_idx
  on public.invoice_penawaran (surat_jalan_id);
