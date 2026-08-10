-- Invoice multi per penawaran: utama (1×), cicilan (banyak), pelunasan (1×).

do $$ begin
  create type public.jenis_invoice_penawaran as enum ('utama', 'cicilan', 'pelunasan');
exception when duplicate_object then null;
end $$;

alter table public.invoice_penawaran
  drop constraint if exists invoice_penawaran_penawaran_id_key;

alter table public.invoice_penawaran
  add column if not exists jenis public.jenis_invoice_penawaran not null default 'utama';

comment on column public.invoice_penawaran.jenis is
  'utama = 1× per penawaran; cicilan = banyak; pelunasan = 1× (tagihan sisa).';

create unique index if not exists invoice_penawaran_satu_utama_idx
  on public.invoice_penawaran (penawaran_id)
  where (jenis = 'utama');

create unique index if not exists invoice_penawaran_satu_pelunasan_idx
  on public.invoice_penawaran (penawaran_id)
  where (jenis = 'pelunasan');

create index if not exists invoice_penawaran_penawaran_jenis_idx
  on public.invoice_penawaran (penawaran_id, jenis);

-- Progress: Invoice = utama/cicilan terbit; Pelunasan = total bayar >= nilai.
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
  v_ada_invoice boolean;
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

    select exists (
      select 1
      from public.invoice_penawaran i
      where i.penawaran_id = v_penawaran_id
        and i.status = 'terbit'
        and i.jenis in ('utama', 'cicilan')
    )
    into v_ada_invoice;

    v_iv := case
      when v_ada_invoice then 'sudah'::public.opsi_invoice
      else 'belum'::public.opsi_invoice
    end;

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
