-- Grant API access untuk anon/authenticated (RLS tetap aktif)
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;

GRANT USAGE ON TYPE public.tipe_pekerjaan TO anon, authenticated, service_role;
GRANT USAGE ON TYPE public.tahap_pekerjaan TO anon, authenticated, service_role;
GRANT USAGE ON TYPE public.tipe_perakitan TO anon, authenticated, service_role;
GRANT USAGE ON TYPE public.status_tahap TO anon, authenticated, service_role;
GRANT USAGE ON TYPE public.status_pembayaran TO anon, authenticated, service_role;
GRANT USAGE ON TYPE public.ketersediaan_bahan TO anon, authenticated, service_role;
GRANT USAGE ON DOMAIN public.persentase TO anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO anon, authenticated, service_role;
