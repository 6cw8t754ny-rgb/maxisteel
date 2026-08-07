-- Sinkron progress invoice/pelunasan dari penawaran + deprecate downpayment_id wajib.

-- ─── downpayment_id boleh null (uang pindah ke penawaran) ────────────────────
alter table public.pekerjaan
  alter column downpayment_id drop not null;

-- ─── Progress: invoice & pelunasan ikut penawaran bila ada ───────────────────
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
  v_penawaran_id uuid;
  v_nilai_total numeric;
  v_total_bayar numeric;
  v_invoice_status public.status_dokumen;
  v_total numeric;
  v_kb_contrib numeric;
  v_cd_contrib numeric;
  v_iv_contrib numeric;
  v_pp_contrib numeric;
begin
  select
    p.tipe,
    p.ketersediaan_bahan,
    p.cat_dasar_bahan,
    p.invoice,
    p.pelunasan_pembayaran,
    p.penawaran_id
  into v_tipe, v_kb, v_cd, v_iv, v_pp, v_penawaran_id
  from public.pekerjaan p
  where p.id = p_id;

  if v_penawaran_id is not null then
    select pn.nilai_total
    into v_nilai_total
    from public.penawaran pn
    where pn.id = v_penawaran_id;

    select i.status
    into v_invoice_status
    from public.invoice_penawaran i
    where i.penawaran_id = v_penawaran_id;

    v_iv := case when v_invoice_status = 'terbit' then 'sudah'::public.opsi_invoice else 'belum'::public.opsi_invoice end;

    select coalesce(sum(pp.jumlah), 0)
    into v_total_bayar
    from public.pembayaran_penawaran pp
    where pp.penawaran_id = v_penawaran_id;

    v_pp := case
      when coalesce(v_nilai_total, 0) > 0 and v_total_bayar >= v_nilai_total
        then 'sudah'::public.pelunasan_pembayaran
      else 'belum'::public.pelunasan_pembayaran
    end;
  end if;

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

-- Refresh semua item pekerjaan dalam satu penawaran
create or replace function public.refresh_pekerjaan_persentase_dari_penawaran()
returns trigger
language plpgsql
as $$
declare
  v_penawaran_id uuid;
begin
  if tg_table_name = 'penawaran' then
    v_penawaran_id := coalesce(new.id, old.id);
  else
    v_penawaran_id := coalesce(new.penawaran_id, old.penawaran_id);
  end if;

  if v_penawaran_id is null then
    return coalesce(new, old);
  end if;

  update public.pekerjaan p
  set persentase_total = public.hitung_persentase_total_pekerjaan(p.id),
      updated_at = now()
  where p.penawaran_id = v_penawaran_id;

  return coalesce(new, old);
end;
$$;

drop trigger if exists penawaran_refresh_pekerjaan_persentase on public.penawaran;
create trigger penawaran_refresh_pekerjaan_persentase
  after update of nilai_total, target_dp on public.penawaran
  for each row execute function public.refresh_pekerjaan_persentase_dari_penawaran();

drop trigger if exists pembayaran_penawaran_refresh_persentase on public.pembayaran_penawaran;
create trigger pembayaran_penawaran_refresh_persentase
  after insert or update or delete on public.pembayaran_penawaran
  for each row execute function public.refresh_pekerjaan_persentase_dari_penawaran();

drop trigger if exists invoice_penawaran_refresh_persentase on public.invoice_penawaran;
create trigger invoice_penawaran_refresh_persentase
  after insert or update or delete on public.invoice_penawaran
  for each row execute function public.refresh_pekerjaan_persentase_dari_penawaran();

-- Saat pekerjaan di-link ke penawaran, hitung ulang
drop trigger if exists pekerjaan_penawaran_id_refresh_persentase on public.pekerjaan;
create or replace function public.refresh_pekerjaan_persentase_on_penawaran_link()
returns trigger
language plpgsql
as $$
begin
  if new.penawaran_id is distinct from old.penawaran_id then
    new.persentase_total := public.hitung_persentase_total_pekerjaan(new.id);
  end if;
  return new;
end;
$$;

create trigger pekerjaan_penawaran_id_refresh_persentase
  before update of penawaran_id on public.pekerjaan
  for each row execute function public.refresh_pekerjaan_persentase_on_penawaran_link();

update public.pekerjaan
set persentase_total = public.hitung_persentase_total_pekerjaan(id);
