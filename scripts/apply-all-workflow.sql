-- MaxiSteel: terapkan semua perubahan workflow (invoice, unlock, bobot, cat dasar bahan)
-- Project: numryettgakegfetyiwg
-- Jalankan sekali di SQL Editor atau via Management API.

-- ─── 1) Invoice ──────────────────────────────────────────────────────────────
do $$ begin
  create type public.opsi_invoice as enum ('belum', 'sudah');
exception when duplicate_object then null;
end $$;

alter table public.pekerjaan
  add column if not exists invoice public.opsi_invoice not null default 'belum';

grant usage on type public.opsi_invoice to anon, authenticated, service_role;

-- ─── 2) Cat dasar bahan ─────────────────────────────────────────────────────
do $$ begin
  create type public.opsi_cat_dasar_bahan as enum ('belum', 'sudah');
exception when duplicate_object then null;
end $$;

alter table public.pekerjaan
  add column if not exists cat_dasar_bahan public.opsi_cat_dasar_bahan not null default 'belum';

grant usage on type public.opsi_cat_dasar_bahan to anon, authenticated, service_role;

-- ─── 3) Unlock trigger lama (pelunasan/ketersediaan/invoice) ────────────────
create or replace function public.cegah_undo_pelunasan_pembayaran()
returns trigger
language plpgsql
as $$
begin
  return new;
end;
$$;

create or replace function public.cegah_undo_invoice()
returns trigger
language plpgsql
as $$
begin
  return new;
end;
$$;

create or replace function public.cegah_undo_ketersediaan_bahan()
returns trigger
language plpgsql
as $$
begin
  return new;
end;
$$;

drop trigger if exists pekerjaan_cegah_undo_ketersediaan on public.pekerjaan;
drop trigger if exists pekerjaan_cegah_undo_invoice on public.pekerjaan;
drop trigger if exists pekerjaan_cegah_undo_pelunasan on public.pekerjaan;

-- ─── 4) Bobot progress sampai pelunasan + cat dasar ─────────────────────────
create or replace function public.hitung_persentase_total_pekerjaan(p_id uuid)
returns public.persentase
language plpgsql
as $$
declare
  v_tipe public.tipe_pekerjaan;
  v_kb public.ketersediaan_bahan;
  v_cd public.opsi_cat_dasar_bahan;
  v_iv public.opsi_invoice;
  v_pp public.pelunasan_pembayaran;
  v_total numeric;
  v_kb_contrib numeric;
  v_cd_contrib numeric;
  v_iv_contrib numeric;
  v_pp_contrib numeric;
begin
  select p.tipe, p.ketersediaan_bahan, p.cat_dasar_bahan, p.invoice, p.pelunasan_pembayaran
  into v_tipe, v_kb, v_cd, v_iv, v_pp
  from public.pekerjaan p
  where p.id = p_id;

  v_iv_contrib := case
    when v_iv = 'sudah' then
      case when v_tipe = 'jasa' then 15 else 12 end
    else 0
  end;

  v_pp_contrib := case
    when v_pp = 'sudah' then
      case when v_tipe = 'jasa' then 15 else 12 end
    else 0
  end;

  if v_tipe = 'jasa' then
    select round(coalesce(pj.persentase, 0) * 0.70 + v_iv_contrib + v_pp_contrib)::public.persentase
    into v_total
    from public.pengerjaan_jasa pj
    where pj.pekerjaan_id = p_id;
  else
    v_kb_contrib := case when v_kb = 'sudah' then 8 else 0 end;
    v_cd_contrib := case when v_cd = 'sudah' then 8 else 0 end;

    select round(
      v_kb_contrib
      + v_cd_contrib
      + coalesce(gk.persentase, 0) * 0.12
      + coalesce(pr.persentase, 0) * 0.18
      + coalesce(pm.persentase, 0) * 0.18
      + coalesce(fn.persentase, 0) * 0.12
      + v_iv_contrib
      + v_pp_contrib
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

drop trigger if exists pekerjaan_sync_persentase_total on public.pekerjaan;

create trigger pekerjaan_sync_persentase_total
  before update of ketersediaan_bahan, cat_dasar_bahan, pelunasan_pembayaran, invoice on public.pekerjaan
  for each row execute function public.refresh_pekerjaan_persentase_from_self();

update public.pekerjaan
set persentase_total = public.hitung_persentase_total_pekerjaan(id);

notify pgrst, 'reload schema';
