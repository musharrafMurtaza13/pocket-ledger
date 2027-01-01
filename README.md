# Pocket Ledger

Personal expenses and accounts with other people. Android app, web portal and one Supabase project. No server of our own.

```
supabase/
  migrations/        6 SQL files: tables, access rules, views, storage, admin, banks and cash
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
| Add entry | `packages/core/src/entries.ts` (`makeEntry`), `packages/core/src/sync/localStore.ts` (`addEntries`, `editEntry`) |
| Running balance | `v_account_ledger` and `v_wallet_ledger` in `supabase/migrations/20261229000006_wallets.sql`, `accountLedger` in `localStore.ts` |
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

To make the APK yourself (the signing key is not in git; the same key is needed to install over an older version):

```
cd apps/mobile
npx expo prebuild --platform android
cd android
gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a ^
  -Pandroid.injected.signing.store.file=D:\keys\pocket-ledger-release.jks ^
  -Pandroid.injected.signing.store.password=... -Pandroid.injected.signing.key.alias=pocketledger -Pandroid.injected.signing.key.password=...
```

The file is `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`. Raise `version` and `android.versionCode` in `app.json` for every new one.

### 5. Become super admin

Sign in once, then run step 2 of `supabase/seed.example.sql`.

### 6. Updating a project that is already running

Run only the new files in `supabase/migrations`, in name order, before you use the new code. Files you have run before must not be run again.

## Tests

```
npm test             accounting, sync, access rules (no database or Docker needed)
npm run typecheck
npm run test:db      same access rules on your own PostgreSQL 15+ (Linux or Mac)
```

## How the phone works without internet

- Opening the app and saving an entry only touch the phone's own encrypted database. Nothing on screen waits for a request.
- Each save also adds a line to `outbox`. The sync worker sends these in order, and the entry shows **Pending** until the server has it.
- Every request has a time limit (`apps/mobile/src/lib/net.ts`), so a weak signal that hangs counts as no signal and is tried again.
- The sync runs while the app is open: at start, when the signal returns, after a save, and every 30 seconds while something is waiting.
- Adding or renaming a bank is the one thing that needs internet, so that two devices do not each create their own.

## Rules to keep when you change things

- Nothing may stand between opening the app and the ledger if it needs the network.

- Never add an edit or delete for amounts. Add a void row and a new entry.
- Every new table needs `user_id`, row level security, a policy and explicit grants. Supabase no longer grants access by itself.
- Never put `service_role` or an `sb_secret_` key in `apps/`.
- A change to the phone's tables goes in as a new item in `MIGRATIONS` in `localDb.ts`. Do not edit an old item.
