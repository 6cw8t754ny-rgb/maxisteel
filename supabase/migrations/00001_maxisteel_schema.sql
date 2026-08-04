-- MaxiSteel — skema awal (semua tahap berbasis persentase 0–100)
-- Hierarki: kontraktor → lokasi → downpayment → pekerjaan → tahap kerja

-- ─── Enum & domain ──────────────────────────────────────────────────────────

create type public.tipe_pekerjaan as enum ('jasa', 'jasa_bahan');

create type public.tahap_pekerjaan as enum (
  'downpayment',
  'pengerjaan',
  'gambar_kerja',
  'perakitan',
  'pemasangan',
  'finishing',
  'selesai',
  'pembayaran'
);

create type public.tipe_perakitan as enum ('lokasi', 'workshop');

create type public.status_tahap as enum ('menunggu', 'proses', 'lengkap');

create type public.status_pembayaran as enum ('pending', 'lunas');

create type public.ketersediaan_bahan as enum ('belum', 'sudah');

create domain public.persentase as smallint
  check (value >= 0 and value <= 100);

-- ─── Kontraktor ─────────────────────────────────────────────────────────────

create table public.kontraktor (
  id uuid primary key default gen_random_uuid(),
  nama text not null,
  telepon text not null default '',
  alamat text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─── Lokasi Proyek ──────────────────────────────────────────────────────────

create table public.lokasi (
  id uuid primary key default gen_random_uuid(),
  kontraktor_id uuid not null references public.kontraktor (id) on delete cascade,
  nama text not null,
  alamat text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index lokasi_kontraktor_id_idx on public.lokasi (kontraktor_id);

-- ─── Downpayment (per lokasi) ───────────────────────────────────────────────

create table public.downpayment (
  id uuid primary key default gen_random_uuid(),
  lokasi_id uuid not null references public.lokasi (id) on delete cascade,
  jumlah numeric(15, 2) not null check (jumlah >= 0),
  jumlah_target numeric(15, 2) not null check (jumlah_target >= 0),
  persentase public.persentase not null default 0,
  tanggal_bayar date not null default current_date,
  status public.status_pembayaran not null default 'pending',
  keterangan text not null default '',
  created_at timestamptz not null default now()
);

create index downpayment_lokasi_id_idx on public.downpayment (lokasi_id);

-- ─── Pekerjaan (cabang Jasa / Jasa+Bahan) ───────────────────────────────────

create table public.pekerjaan (
  id uuid primary key default gen_random_uuid(),
  lokasi_id uuid not null references public.lokasi (id) on delete cascade,
  downpayment_id uuid not null references public.downpayment (id) on delete restrict,
  nama text not null,
  tipe public.tipe_pekerjaan not null,
  tahap_saat_ini public.tahap_pekerjaan not null default 'downpayment',
  ketersediaan_bahan public.ketersediaan_bahan not null default 'belum',
  persentase_total public.persentase not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index pekerjaan_lokasi_id_idx on public.pekerjaan (lokasi_id);
create index pekerjaan_downpayment_id_idx on public.pekerjaan (downpayment_id);

-- ─── Tahap Jasa (pengerjaan + pelunasan) ─────────────────────────────────────

create table public.pengerjaan_jasa (
  id uuid primary key default gen_random_uuid(),
  pekerjaan_id uuid not null unique references public.pekerjaan (id) on delete cascade,
  persentase public.persentase not null default 0,
  status public.status_tahap not null default 'menunggu',
  catatan text not null default '',
  selesai_pada timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─── Tahap Jasa+Bahan ───────────────────────────────────────────────────────

create table public.gambar_kerja (
  id uuid primary key default gen_random_uuid(),
  pekerjaan_id uuid not null unique references public.pekerjaan (id) on delete cascade,
  persentase public.persentase not null default 0,
  status public.status_tahap not null default 'menunggu',
  catatan text not null default '',
  file_referensi text,
  selesai_pada timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.perakitan (
  id uuid primary key default gen_random_uuid(),
  pekerjaan_id uuid not null unique references public.pekerjaan (id) on delete cascade,
  tipe public.tipe_perakitan not null,
  persentase public.persentase not null default 0,
  status public.status_tahap not null default 'menunggu',
  catatan text not null default '',
  mulai_pada timestamptz,
  selesai_pada timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.pemasangan (
  id uuid primary key default gen_random_uuid(),
  pekerjaan_id uuid not null unique references public.pekerjaan (id) on delete cascade,
  persentase public.persentase not null default 0,
  status public.status_tahap not null default 'menunggu',
  catatan text not null default '',
  mulai_pada timestamptz,
  selesai_pada timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.finishing (
  id uuid primary key default gen_random_uuid(),
  pekerjaan_id uuid not null unique references public.pekerjaan (id) on delete cascade,
  persentase public.persentase not null default 0,
  status public.status_tahap not null default 'menunggu',
  catatan text not null default '',
  mulai_pada timestamptz,
  selesai_pada timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─── Pembayaran pelunasan (tipe jasa) ───────────────────────────────────────

create table public.pembayaran (
  id uuid primary key default gen_random_uuid(),
  pekerjaan_id uuid not null references public.pekerjaan (id) on delete cascade,
  jumlah numeric(15, 2) not null check (jumlah >= 0),
  jumlah_target numeric(15, 2) not null check (jumlah_target >= 0),
  persentase public.persentase not null default 0,
  tanggal_bayar date not null default current_date,
  status public.status_pembayaran not null default 'pending',
  keterangan text not null default '',
  created_at timestamptz not null default now()
);

create index pembayaran_pekerjaan_id_idx on public.pembayaran (pekerjaan_id);

-- ─── Audit trail tahap ────────────────────────────────────────────────────────

create table public.riwayat_tahap (
  id uuid primary key default gen_random_uuid(),
  pekerjaan_id uuid not null references public.pekerjaan (id) on delete cascade,
  dari_tahap public.tahap_pekerjaan,
  ke_tahap public.tahap_pekerjaan not null,
  persentase public.persentase not null default 0,
  catatan text not null default '',
  dibuat_pada timestamptz not null default now()
);

create index riwayat_tahap_pekerjaan_id_idx on public.riwayat_tahap (pekerjaan_id);

-- ─── Helper: status dari persentase ─────────────────────────────────────────

create or replace function public.status_dari_persentase(p public.persentase)
returns public.status_tahap
language sql
immutable
as $$
  select case
    when p = 0 then 'menunggu'::public.status_tahap
    when p = 100 then 'lengkap'::public.status_tahap
    else 'proses'::public.status_tahap
  end;
$$;

-- ─── Trigger: updated_at ─────────────────────────────────────────────────────

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger kontraktor_updated_at
  before update on public.kontraktor
  for each row execute function public.set_updated_at();

create trigger lokasi_updated_at
  before update on public.lokasi
  for each row execute function public.set_updated_at();

create trigger pekerjaan_updated_at
  before update on public.pekerjaan
  for each row execute function public.set_updated_at();

create trigger pengerjaan_jasa_updated_at
  before update on public.pengerjaan_jasa
  for each row execute function public.set_updated_at();

create trigger gambar_kerja_updated_at
  before update on public.gambar_kerja
  for each row execute function public.set_updated_at();

create trigger perakitan_updated_at
  before update on public.perakitan
  for each row execute function public.set_updated_at();

create trigger pemasangan_updated_at
  before update on public.pemasangan
  for each row execute function public.set_updated_at();

create trigger finishing_updated_at
  before update on public.finishing
  for each row execute function public.set_updated_at();

-- ─── Trigger: sync persentase downpayment dari jumlah ────────────────────────

create or replace function public.sync_downpayment_persentase()
returns trigger
language plpgsql
as $$
begin
  if new.jumlah_target > 0 then
    new.persentase = least(
      100,
      greatest(0, round((new.jumlah / new.jumlah_target) * 100)::smallint)
    );
  end if;

  new.status = case
    when new.persentase = 100 then 'lunas'::public.status_pembayaran
    else 'pending'::public.status_pembayaran
  end;

  return new;
end;
$$;

create trigger downpayment_sync_persentase
  before insert or update on public.downpayment
  for each row execute function public.sync_downpayment_persentase();

-- ─── Trigger: sync persentase pembayaran dari jumlah ─────────────────────────

create or replace function public.sync_pembayaran_persentase()
returns trigger
language plpgsql
as $$
begin
  if new.jumlah_target > 0 then
    new.persentase = least(
      100,
      greatest(0, round((new.jumlah / new.jumlah_target) * 100)::smallint)
    );
  end if;

  new.status = case
    when new.persentase = 100 then 'lunas'::public.status_pembayaran
    else 'pending'::public.status_pembayaran
  end;

  return new;
end;
$$;

create trigger pembayaran_sync_persentase
  before insert or update on public.pembayaran
  for each row execute function public.sync_pembayaran_persentase();

-- ─── Trigger: sync status tahap dari persentase ─────────────────────────────

create or replace function public.sync_status_dari_persentase()
returns trigger
language plpgsql
as $$
begin
  new.status = public.status_dari_persentase(new.persentase);

  if new.persentase = 100 then
    new.selesai_pada = coalesce(new.selesai_pada, now());
  end if;

  return new;
end;
$$;

create trigger pengerjaan_jasa_sync_status
  before insert or update on public.pengerjaan_jasa
  for each row execute function public.sync_status_dari_persentase();

create trigger gambar_kerja_sync_status
  before insert or update on public.gambar_kerja
  for each row execute function public.sync_status_dari_persentase();

create trigger perakitan_sync_status
  before insert or update on public.perakitan
  for each row execute function public.sync_status_dari_persentase();

create trigger pemasangan_sync_status
  before insert or update on public.pemasangan
  for each row execute function public.sync_status_dari_persentase();

create trigger finishing_sync_status
  before insert or update on public.finishing
  for each row execute function public.sync_status_dari_persentase();

-- ─── Trigger: hitung persentase_total pekerjaan ────────────────────────────

create or replace function public.hitung_persentase_total_pekerjaan(p_id uuid)
returns public.persentase
language plpgsql
as $$
declare
  v_tipe public.tipe_pekerjaan;
  v_dp public.persentase;
  v_total numeric;
begin
  select p.tipe, coalesce(d.persentase, 0)
  into v_tipe, v_dp
  from public.pekerjaan p
  join public.downpayment d on d.id = p.downpayment_id
  where p.id = p_id;

  if v_tipe = 'jasa' then
    select round(
      v_dp * 0.20
      + coalesce(pj.persentase, 0) * 0.60
      + coalesce(
          (select max(pe.persentase) from public.pembayaran pe where pe.pekerjaan_id = p_id),
          0
        ) * 0.20
    )::public.persentase
    into v_total
    from public.pengerjaan_jasa pj
    where pj.pekerjaan_id = p_id;
  else
    select round(
      v_dp * 0.10
      + coalesce(gk.persentase, 0) * 0.15
      + coalesce(pr.persentase, 0) * 0.25
      + coalesce(pm.persentase, 0) * 0.30
      + coalesce(fn.persentase, 0) * 0.20
    )::public.persentase
    into v_total
    from public.gambar_kerja gk
    left join public.perakitan pr on pr.pekerjaan_id = p_id
    left join public.pemasangan pm on pm.pekerjaan_id = p_id
    left join public.finishing fn on fn.pekerjaan_id = p_id
    where gk.pekerjaan_id = p_id;
  end if;

  return coalesce(v_total, 0)::public.persentase;
end;
$$;

create or replace function public.refresh_pekerjaan_persentase_total()
returns trigger
language plpgsql
as $$
declare
  v_pekerjaan_id uuid;
begin
  v_pekerjaan_id = coalesce(new.pekerjaan_id, old.pekerjaan_id);

  update public.pekerjaan
  set persentase_total = public.hitung_persentase_total_pekerjaan(v_pekerjaan_id)
  where id = v_pekerjaan_id;

  return coalesce(new, old);
end;
$$;

create trigger refresh_total_after_pengerjaan_jasa
  after insert or update or delete on public.pengerjaan_jasa
  for each row execute function public.refresh_pekerjaan_persentase_total();

create trigger refresh_total_after_gambar_kerja
  after insert or update or delete on public.gambar_kerja
  for each row execute function public.refresh_pekerjaan_persentase_total();

create trigger refresh_total_after_perakitan
  after insert or update or delete on public.perakitan
  for each row execute function public.refresh_pekerjaan_persentase_total();

create trigger refresh_total_after_pemasangan
  after insert or update or delete on public.pemasangan
  for each row execute function public.refresh_pekerjaan_persentase_total();

create trigger refresh_total_after_finishing
  after insert or update or delete on public.finishing
  for each row execute function public.refresh_pekerjaan_persentase_total();

create trigger refresh_total_after_pembayaran
  after insert or update or delete on public.pembayaran
  for each row execute function public.refresh_pekerjaan_persentase_total();

-- ─── Trigger: init tahap saat pekerjaan dibuat ─────────────────────────────

create or replace function public.set_tahap_pekerjaan_before_insert()
returns trigger
language plpgsql
as $$
begin
  if new.tipe = 'jasa_bahan' then
    new.tahap_saat_ini = 'gambar_kerja';
  elsif new.tipe = 'jasa' then
    new.tahap_saat_ini = 'pengerjaan';
  end if;
  return new;
end;
$$;

create trigger pekerjaan_set_tahap_before_insert
  before insert on public.pekerjaan
  for each row execute function public.set_tahap_pekerjaan_before_insert();

create or replace function public.init_tahap_pekerjaan_after_insert()
returns trigger
language plpgsql
as $$
begin
  if new.tipe = 'jasa_bahan' then
    insert into public.gambar_kerja (pekerjaan_id, persentase)
    values (new.id, 0)
    on conflict (pekerjaan_id) do nothing;

    insert into public.perakitan (pekerjaan_id, tipe, persentase)
    values (new.id, 'workshop', 0)
    on conflict (pekerjaan_id) do nothing;

    insert into public.pemasangan (pekerjaan_id, persentase)
    values (new.id, 0)
    on conflict (pekerjaan_id) do nothing;

    insert into public.finishing (pekerjaan_id, persentase)
    values (new.id, 0)
    on conflict (pekerjaan_id) do nothing;
  elsif new.tipe = 'jasa' then
    insert into public.pengerjaan_jasa (pekerjaan_id, persentase)
    values (new.id, 0)
    on conflict (pekerjaan_id) do nothing;
  end if;

  insert into public.riwayat_tahap (pekerjaan_id, ke_tahap, persentase, catatan)
  values (new.id, new.tahap_saat_ini, 0, 'Pekerjaan dibuat');

  return new;
end;
$$;

create trigger pekerjaan_init_tahap_after_insert
  after insert on public.pekerjaan
  for each row execute function public.init_tahap_pekerjaan_after_insert();

-- ─── RLS (development) ───────────────────────────────────────────────────────

alter table public.kontraktor enable row level security;
alter table public.lokasi enable row level security;
alter table public.downpayment enable row level security;
alter table public.pekerjaan enable row level security;
alter table public.pengerjaan_jasa enable row level security;
alter table public.gambar_kerja enable row level security;
alter table public.perakitan enable row level security;
alter table public.pemasangan enable row level security;
alter table public.finishing enable row level security;
alter table public.pembayaran enable row level security;
alter table public.riwayat_tahap enable row level security;

create policy "dev_all_kontraktor" on public.kontraktor for all using (true) with check (true);
create policy "dev_all_lokasi" on public.lokasi for all using (true) with check (true);
create policy "dev_all_downpayment" on public.downpayment for all using (true) with check (true);
create policy "dev_all_pekerjaan" on public.pekerjaan for all using (true) with check (true);
create policy "dev_all_pengerjaan_jasa" on public.pengerjaan_jasa for all using (true) with check (true);
create policy "dev_all_gambar_kerja" on public.gambar_kerja for all using (true) with check (true);
create policy "dev_all_perakitan" on public.perakitan for all using (true) with check (true);
create policy "dev_all_pemasangan" on public.pemasangan for all using (true) with check (true);
create policy "dev_all_finishing" on public.finishing for all using (true) with check (true);
create policy "dev_all_pembayaran" on public.pembayaran for all using (true) with check (true);
create policy "dev_all_riwayat_tahap" on public.riwayat_tahap for all using (true) with check (true);

-- ─── Realtime ─────────────────────────────────────────────────────────────────

alter publication supabase_realtime add table public.kontraktor;
alter publication supabase_realtime add table public.lokasi;
alter publication supabase_realtime add table public.downpayment;
alter publication supabase_realtime add table public.pekerjaan;
alter publication supabase_realtime add table public.pengerjaan_jasa;
alter publication supabase_realtime add table public.gambar_kerja;
alter publication supabase_realtime add table public.perakitan;
alter publication supabase_realtime add table public.pemasangan;
alter publication supabase_realtime add table public.finishing;
alter publication supabase_realtime add table public.pembayaran;
