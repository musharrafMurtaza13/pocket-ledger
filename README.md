# Pocket Ledger

Personal expenses and accounts with other people. Android app, web portal and one Supabase project. No server of our own.

```
supabase/
  migrations/        5 SQL files: tables, access rules, views, storage, admin
  seed.example.sql   invite emails, make yourself super admin
  tests/             security and accounting tests in SQL
packages/core/       shared TypeScript: money, voids, statement, hints
  src/sync/          phone database, upload queue, sync worker, Supabase calls
  test/              tests, run against a real Postgres (PGlite) and SQLite
apps/web/            Next.js portal and super admin page (static export)
apps/mobile/         Expo Android app
```

Where the main pieces are:

| Piece | File |
| --- | --- |
| Auth guard | `apps/mobile/src/app/_layout.tsx`, `apps/web/src/components/AuthGuard.tsx` |
| Add entry | `packages/core/src/entries.ts` (`makeEntry`), `packages/core/src/sync/localStore.ts` (`addEntry`) |
| Running balance | `v_account_ledger` in `supabase/migrations/20261225000003_views.sql`, `accountLedger` in `localStore.ts` |
| Sync worker | `packages/core/src/sync/worker.ts` |
| PDF and share | `apps/mobile/src/lib/statement.ts`, `apps/web/src/lib/statementPdf.ts` |

## Set up

You need Node 22.13 or newer. For the Android app also Android Studio (SDK Platform 37 and JDK 17).

### 1. Supabase

1. Create a project at supabase.com.
2. In the SQL editor run the files in `supabase/migrations` one by one, in name order.
3. Run step 1 of `supabase/seed.example.sql` with your real Google emails. **Nobody can sign up before this, including you.**

### 2. Google sign-in

1. In Google Cloud Console create an OAuth client of type **Web application**. Both apps use this one client.
2. Add the redirect URI shown in Supabase under Authentication > Providers > Google. It looks like `https://YOUR-PROJECT.supabase.co/auth/v1/callback`.
3. Paste the client ID and secret into that same Supabase page and turn Google on.
4. In Supabase under Authentication > URL Configuration add these redirect URLs:
   - `pocketledger://login`
   - `http://localhost:3000/login/`
   - `https://YOUR-WEB-ADDRESS/login/`

### 3. Web portal

```
npm install
copy apps\web\.env.example apps\web\.env.local     (then fill in both values)
npm run web                                        http://localhost:3000
npm run build:web                                  static files in apps/web/out
```

Upload `apps/web/out` to any static host. `apps/web/vercel.json` holds the security headers for Vercel; on another host set the same headers there.

### 4. Android app

```
copy apps\mobile\.env.example apps\mobile\.env     (then fill in both values)
npm run android                                    builds and starts it on a connected phone or emulator
```

Expo Go does not work, because the encrypted database needs its own build.

On Windows keep the project in a short path such as `D:\pl`. Android builds can fail on long paths.

### 5. Become super admin

Sign in once, then run step 2 of `supabase/seed.example.sql`.

## Tests

```
npm test             accounting, sync, access rules (no database or Docker needed)
npm run typecheck
npm run test:db      same access rules on your own PostgreSQL 15+ (Linux or Mac)
```

## Rules to keep when you change things

- Never add an edit or delete for amounts. Add a void row and a new entry.
- Every new table needs `user_id`, row level security, a policy and explicit grants. Supabase no longer grants access by itself.
- Never put `service_role` or an `sb_secret_` key in `apps/`.
- A change to the phone's tables goes in as a new item in `MIGRATIONS` in `localDb.ts`. Do not edit an old item.
