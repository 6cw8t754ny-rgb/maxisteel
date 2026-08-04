-- Trigger & persentase pelunasan (Sudah = 100%, tanpa syarat downpayment)

create or replace function public.hitung_persentase_total_pekerjaan(p_id uuid)
returns public.persentase
language plpgsql
as $$
declare
  v_tipe public.tipe_pekerjaan;
  v_kb public.ketersediaan_bahan;
  v_pp public.pelunasan_pembayaran;
  v_total numeric;
  v_kb_contrib numeric;
begin
  select p.tipe, p.ketersediaan_bahan, p.pelunasan_pembayaran
  into v_tipe, v_kb, v_pp
  from public.pekerjaan p
  where p.id = p_id;

  if v_pp = 'sudah' then
    return 100::public.persentase;
  end if;

  if v_tipe = 'jasa' then
    select round(coalesce(pj.persentase, 0) * 0.80)::public.persentase
    into v_total
    from public.pengerjaan_jasa pj
    where pj.pekerjaan_id = p_id;
  else
    v_kb_contrib := case when v_kb = 'sudah' then 11 else 0 end;

    select round(
      v_kb_contrib
      + coalesce(gk.persentase, 0) * 0.13
      + coalesce(pr.persentase, 0) * 0.24
      + coalesce(pm.persentase, 0) * 0.24
      + coalesce(fn.persentase, 0) * 0.16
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

create or replace function public.cegah_undo_pelunasan_pembayaran()
returns trigger
language plpgsql
as $$
begin
  if old.pelunasan_pembayaran = 'sudah' and new.pelunasan_pembayaran = 'belum' then
    raise exception 'Pelunasan pembayaran sudah Sudah dan tidak dapat diubah.';
  end if;
  return new;
end;
$$;

create or replace function public.refresh_pekerjaan_persentase_from_self()
returns trigger
language plpgsql
as $$
begin
  new.persentase_total := public.hitung_persentase_total_pekerjaan(new.id);
  return new;
end;
$$;

drop trigger if exists pekerjaan_cegah_undo_pelunasan on public.pekerjaan;
create trigger pekerjaan_cegah_undo_pelunasan
  before update of pelunasan_pembayaran on public.pekerjaan
  for each row execute function public.cegah_undo_pelunasan_pembayaran();

drop trigger if exists pekerjaan_sync_persentase_total on public.pekerjaan;
create trigger pekerjaan_sync_persentase_total
  before update of ketersediaan_bahan, pelunasan_pembayaran on public.pekerjaan
  for each row execute function public.refresh_pekerjaan_persentase_from_self();

update public.pekerjaan
set persentase_total = public.hitung_persentase_total_pekerjaan(id);

notify pgrst, 'reload schema';
