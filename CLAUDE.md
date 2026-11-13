# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Overview

MaxiSteel is an Indonesian-language internal app for a steel-fabrication business: kontraktor → lokasi proyek → penawaran (quotation) → pekerjaan (jobs) → produksi → invoice/pelunasan, plus jadwal, modal (cost), stok (inventory), PO bahan and dokumen. UI text, table/column names and domain terms are Indonesian — keep that naming. Stack: Next.js 16 (App Router, React 19, Tailwind 4), Supabase (Postgres, accessed directly from the client via `@supabase/supabase-js`), `pdf-lib` for PDFs. Next 16 differs from older versions — consult `node_modules/next/dist/docs/` before using framework APIs (e.g. middleware is `proxy.ts`, not `middleware.ts`).

## Commands

```bash
npm run dev         # next dev on 0.0.0.0:3000
npm run build       # production build
npm run lint        # eslint (currently reports many warnings and some errors; don't treat as clean baseline)
npx tsc --noEmit    # typecheck
npm run db:push     # apply supabase/migrations/*.sql via Supabase management API (needs SUPABASE_ACCESS_TOKEN in .env.local)
npm run db:status   # check DB connectivity/health
SUPABASE_DB_URL='<session pooler url>' ./scripts/backup-db.sh   # pg_dump of schema public to ~/backups (uses postgresql-client-17)
```

There is no test framework; `scripts/test-downpayment-update.mjs` is a one-off script. Production runs as the systemd service `maxisteel` (`next start`) — see `docs/deploy.md`. Don't run `next dev` alongside it on the VPS (~2 GB RAM, causes 502s).

Env (`.env.example`): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (required, server-only), `SUPABASE_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN`, optional `APP_AUTH_SECRET` (session HMAC secret; falls back to an insecure dev default).

## Architecture

- **Auth & roles** — custom, not Supabase Auth. Users live in the `app_user` table; login (`app/actions/app-auth.ts`, `app/masuk`) sets a cookie `userId.role.hmac`. `proxy.ts` verifies the HMAC on every request and enforces per-role route access via `roleAllowsPath` in `lib/app-auth.ts` (roles: `pimpinan` = all, `supervisor` = all except `/`, `admin` = modal/finance/dokumen/stok, `drafter` = produksi/gambar-drafter). Permission helpers (`canEditAny`, `canManageInvoice`, …) live in the same file. New routes must be added to the role allowlists there.
- **Data layer** — pages and `components/*` talk to Supabase directly (`lib/supabase/client.ts`, `server.ts`); browser requests go through the authenticated route handler `app/supabase-proxy/[...path]/route.ts`, which checks the session cookie, applies per-role table/bucket rules from `lib/supabase/proxy-policy.ts` (update it when adding tables or buckets) and forwards to Supabase with the server-only `SUPABASE_SERVICE_ROLE_KEY`. The `anon`/`authenticated` roles have no grants (migration `00058`); server code uses `createSupabaseServerClient` (service role). `.channel()` Realtime is emulated by polling in `lib/supabase/client.ts`. PostgREST caps responses at 1000 rows: for large tables (`biaya_bahan_pekerjaan`, `ongkos_tukang_pekerjaan`) use `fetchAllRows` from `lib/supabase/fetch-all.ts` with a stable `.order()`. Types are in `lib/database.types.ts`. Business logic is concentrated in `lib/` (`workflow.ts`, `pekerjaan-stages.ts`, `finance.ts`, `penawaran.ts`, `modal.ts`, `stok*.ts`, `jadwal-*.ts`, `*-pdf.ts`), with UI in `components/<feature>/` mirroring the `app/<feature>/` routes.
- **Schema & migrations** — `supabase/migrations/000NN_*.sql` is the source of truth and logic-heavy: progress percentages, status transitions, locks and syncs are implemented in DB triggers (e.g. `persentase` → status `menunggu/proses/lengkap`; progress is computed from stage weights, never entered manually). When changing workflow behavior, check both the SQL triggers and `lib/workflow.ts` so they stay consistent. `scripts/apply-*.mjs/.sql` are older ad-hoc per-migration appliers; for new changes add a numbered migration and use `npm run db:push`.
- **Business rules** — `docs/skema-maxisteel.md` is the authoritative description of the workflow (JASA vs JASA_BAHAN stages, stage weights, "update di" single-source-of-truth table: Gambar Kerja is edited only in Gambar Drafter, team/estimates in Jadwal Produksi, invoices/payments in Penawaran keuangan). Read it before touching progress, invoice or payment logic.
- **PDFs & printing** — invoice, surat jalan (LX310 NCR dot-matrix flow), penawaran and PO bahan are generated client-side with `pdf-lib` + `@pdf-lib/fontkit` (`lib/*-pdf.ts`, `lib/open-printer-dialog.ts`).

## Repo notes

- `laserhpp/` is a separate, unrelated project (own AGENTS.md, backend/frontend, docker-compose) and is untracked. It is not part of the MaxiSteel app yet, but is planned to be integrated later — don't delete or move it.
- `claude-desktop_*.deb` in the root is an untracked stray download; don't commit it.
- `.env.local` is gitignored.
