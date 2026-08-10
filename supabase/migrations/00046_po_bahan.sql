-- PO Bahan (mirip surat jalan): header + item per penawaran

do $$ begin
  create type public.status_po_bahan as enum ('draft', 'dipesan', 'diterima');
exception
  when duplicate_object then null;
end $$;

create table if not exists public.po_bahan (
  id uuid primary key default gen_random_uuid(),
  penawaran_id uuid not null references public.penawaran (id) on delete cascade,
  nomor text not null,
  tanggal date not null default (timezone('Asia/Jakarta', now()))::date,
  supplier text not null default '',
  keterangan text not null default '',
  status public.status_po_bahan not null default 'draft',
  pdf_dibuat_at timestamptz,
  dicetak_at timestamptz,
  created_by uuid references public.app_user (id),
  updated_by uuid references public.app_user (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists po_bahan_nomor_uidx on public.po_bahan (nomor);
create index if not exists po_bahan_penawaran_idx on public.po_bahan (penawaran_id);

create table if not exists public.po_bahan_item (
  id uuid primary key default gen_random_uuid(),
  po_bahan_id uuid not null references public.po_bahan (id) on delete cascade,
  uraian text not null default '',
  ukuran text not null default '',
  qty numeric not null default 0 check (qty >= 0),
  created_by uuid references public.app_user (id),
  updated_by uuid references public.app_user (id),
  created_at timestamptz not null default now()
);

create index if not exists po_bahan_item_po_idx on public.po_bahan_item (po_bahan_id);
