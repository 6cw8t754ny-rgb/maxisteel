-- Mode wajib stok dari gudang (sekali aktifkan, tidak bisa dibatalkan via UI)

create table if not exists public.pengaturan_sistem (
  id integer primary key default 1 check (id = 1),
  stok_wajib_gudang boolean not null default false,
  stok_wajib_gudang_at timestamptz,
  stok_wajib_gudang_by uuid references public.app_user (id) on delete set null,
  updated_at timestamptz not null default now()
);

comment on table public.pengaturan_sistem is
  'Pengaturan global aplikasi (satu baris).';
comment on column public.pengaturan_sistem.stok_wajib_gudang is
  'Jika true: Aktual bahan wajib ambil dari gudang (harga FIFO terkunci). Transisi selesai.';
comment on column public.pengaturan_sistem.stok_wajib_gudang_at is
  'Waktu aktivasi sekali-pakai mode wajib gudang.';
comment on column public.pengaturan_sistem.stok_wajib_gudang_by is
  'User (pimpinan/supervisor) yang mengaktifkan.';

insert into public.pengaturan_sistem (id, stok_wajib_gudang)
values (1, false)
on conflict (id) do nothing;

alter table public.pengaturan_sistem enable row level security;

drop policy if exists "dev_all_pengaturan_sistem" on public.pengaturan_sistem;
create policy "dev_all_pengaturan_sistem" on public.pengaturan_sistem
  for all using (true) with check (true);

grant select, insert, update, delete on public.pengaturan_sistem
  to anon, authenticated, service_role;
