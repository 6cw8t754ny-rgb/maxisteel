-- Opsi downpayment per item pekerjaan (Ada / Tidak)

create type public.opsi_downpayment as enum ('ada', 'tidak');

alter table public.pekerjaan
  add column if not exists opsi_downpayment public.opsi_downpayment not null default 'tidak';

grant usage on type public.opsi_downpayment to anon, authenticated, service_role;

-- Update perhitungan persentase total dengan opsi downpayment.
create or replace function public.hitung_persentase_total_pekerjaan(p_id uuid)
returns public.persentase
language plpgsql
as $$
declare
  v_tipe public.tipe_pekerjaan;
  v_kb public.ketersediaan_bahan;
  v_dp public.opsi_downpayment;
  v_total numeric;
  v_dp_contrib numeric;
  v_kb_contrib numeric;
begin
  select p.tipe, p.ketersediaan_bahan, p.opsi_downpayment
  into v_tipe, v_kb, v_dp
  from public.pekerjaan p
  where p.id = p_id;

  v_dp_contrib := case when v_dp = 'ada' then
    case when v_tipe = 'jasa' then 20 else 10 end
  else 0 end;

  if v_tipe = 'jasa' then
    select round(
      v_dp_contrib + coalesce(pj.persentase, 0) * 0.80
    )::public.persentase
    into v_total
    from public.pengerjaan_jasa pj
    where pj.pekerjaan_id = p_id;
  else
    v_kb_contrib := case when v_kb = 'sudah' then 10 else 0 end;

    select round(
      v_dp_contrib
      + v_kb_contrib
      + coalesce(gk.persentase, 0) * 0.15
      + coalesce(pr.persentase, 0) * 0.25
      + coalesce(pm.persentase, 0) * 0.25
      + coalesce(fn.persentase, 0) * 0.15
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
  before update of ketersediaan_bahan, opsi_downpayment on public.pekerjaan
  for each row execute function public.refresh_pekerjaan_persentase_from_self();

update public.pekerjaan
set persentase_total = public.hitung_persentase_total_pekerjaan(id);
