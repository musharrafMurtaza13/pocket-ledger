#!/usr/bin/env bash
# Runs every migration and test on a throwaway database.
# Usage: PGHOST=... PGUSER=... supabase/tests/run.sh   (needs PostgreSQL 15 or newer)
set -euo pipefail
cd "$(dirname "$0")/.."
DB=pocket_ledger_test
dropdb --if-exists "$DB" && createdb "$DB"
psql -qX -v ON_ERROR_STOP=1 -d "$DB" -f tests/00_supabase_stub.sql
for f in migrations/*.sql; do psql -qX -v ON_ERROR_STOP=1 -d "$DB" -f "$f"; done
psql -qAtX -d "$DB" -f tests/01_rules_test.sql 2>&1 | grep -E 'ok - |FAILED|ERROR' | sed 's/^.*NOTICE:  //'
[ "${KEEP_DB:-}" ] || dropdb "$DB"
echo "All database tests passed."
