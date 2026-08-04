-- Jalankan di Supabase Dashboard → SQL Editor
-- Kolom invoice + bobot persentase (Jasa +20% / Jasa+Bahan +12%)

do $$ begin
  create type public.opsi_invoice as enum ('belum', 'sudah');
exception when duplicate_object then null;
end $$;

alter table public.pekerjaan
  add column if not exists invoice public.opsi_invoice not null default 'belum';

grant usage on type public.opsi_invoice to anon, authenticated, service_role;

create or replace function public.cegah_undo_invoice()
returns trigger
language plpgsql
as $$
begin
  if old.invoice = 'sudah' and new.invoice = 'belum' then
    raise exception 'Invoice sudah Sudah dan tidak dapat diubah.';
  end if;
  return new;
end;
$$;

drop trigger if exists pekerjaan_cegah_undo_invoice on public.pekerjaan;
create trigger pekerjaan_cegah_undo_invoice
  before update of invoice on public.pekerjaan
  for each row execute function public.cegah_undo_invoice();

create or replace function public.hitung_persentase_total_pekerjaan(p_id uuid)
returns public.persentase
language plpgsql
as $$
declare
  v_tipe public.tipe_pekerjaan;
  v_kb public.ketersediaan_bahan;
  v_iv public.opsi_invoice;
  v_pp public.pelunasan_pembayaran;
  v_total numeric;
  v_kb_contrib numeric;
  v_iv_contrib numeric;
  v_pp_contrib numeric;
begin
  select p.tipe, p.ketersediaan_bahan, p.invoice, p.pelunasan_pembayaran
  into v_tipe, v_kb, v_iv, v_pp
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
    v_kb_contrib := case when v_kb = 'sudah' then 10 else 0 end;

    select round(
      v_kb_contrib
      + coalesce(gk.persentase, 0) * 0.12
      + coalesce(pr.persentase, 0) * 0.20
      + coalesce(pm.persentase, 0) * 0.20
      + coalesce(fn.persentase, 0) * 0.14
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
  before update of ketersediaan_bahan, pelunasan_pembayaran, invoice on public.pekerjaan
  for each row execute function public.refresh_pekerjaan_persentase_from_self();

update public.pekerjaan
set persentase_total = public.hitung_persentase_total_pekerjaan(id);

-- Sementara unlock: tidak kunci undo
drop trigger if exists pekerjaan_cegah_undo_ketersediaan on public.pekerjaan;
drop trigger if exists pekerjaan_cegah_undo_invoice on public.pekerjaan;
drop trigger if exists pekerjaan_cegah_undo_pelunasan on public.pekerjaan;

notify pgrst, 'reload schema';
