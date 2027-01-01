import { readdirSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { PGlite } from '@electric-sql/pglite';
import { createSqlDb, LocalStore, migrateLocalDb, PermanentError, TransientError, type Remote, type SqlDb } from '../src/index';

const supabaseDir = new URL('../../../supabase/', import.meta.url);
export const sql = (path: string) => readFileSync(new URL(path, supabaseDir), 'utf8');

/** A real Postgres (compiled to WebAssembly) with every migration applied, or only those up to a version. */
export async function freshServer(upTo = '9'): Promise<PGlite> {
  const pg = await PGlite.create();
  await pg.exec(sql('tests/00_supabase_stub.sql'));
  for (const f of readdirSync(new URL('migrations/', supabaseDir)).sort()) if (f.slice(0, 14) <= upTo) await pg.exec(sql(`migrations/${f}`));
  return pg;
}

export async function signUp(pg: PGlite, email: string): Promise<string> {
  const id = randomUUID();
  await pg.query('insert into private.allowed_emails (email) values ($1)', [email]);
  await pg.query('insert into auth.users (id, email) values ($1, $2)', [id, email]);
  return id;
}

/** The phone's SQLite, using Node's built-in engine. */
export function memoryDb(): SqlDb {
  const db = new DatabaseSync(':memory:');
  return createSqlDb({
    exec: async (s) => void db.exec(s),
    run: async (s, p) => void db.prepare(s).run(...p),
    all: async (s, p) => db.prepare(s).all(...p).map((r) => ({ ...r })) as never,
  });
}

export async function newPhone(userId: string, now: () => Date = () => new Date()) {
  const db = memoryDb();
  await migrateLocalDb(db);
  return { db, store: new LocalStore(db, { userId, newId: randomUUID, now }) };
}

export interface Net {
  online: boolean;
  /** Server commits, but the phone never hears back. */
  loseNextReply: boolean;
  files: Set<string>;
}

/** Same calls as createRemote(), run as the signed-in user straight against the test Postgres. */
export function pgRemote(pg: PGlite, userId: string, net: Net): Remote {
  async function asUser<T>(work: (q: (text: string, params?: unknown[]) => Promise<T[]>) => Promise<unknown>): Promise<T[]> {
    if (!net.online) throw new TransientError('Network request failed');
    let out: T[] = [];
    try {
      await pg.transaction(async (tx) => {
        await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: userId })]);
        await tx.exec('set local role authenticated');
        out = (await work(async (text, params) => (await tx.query<T>(text, params as never[])).rows)) as T[];
      });
    } catch (e) {
      const err = e as { message: string; code: string; constraint?: string };
      throw new PermanentError(err.message, err.code, err.constraint);
    }
    if (net.loseNextReply) {
      net.loseNextReply = false;
      throw new TransientError('Connection reset');
    }
    return out;
  }
  const insert = (table: string, rows: object | object[], conflict: string) => {
    const list = [rows].flat();
    const keys = Object.keys(list[0]!);
    let n = 0;
    const values = list.map(() => `(${keys.map(() => `$${++n}`)})`);
    return asUser((q) =>
      q(`insert into ${table} (${keys}) values ${values} on conflict (${conflict}) do nothing`, list.flatMap((r) => Object.values(r))),
    ).then(() => {});
  };
  return {
    insertCounterparty: (r) => insert('counterparties', r, 'id'),
    updateCounterparty: (r) =>
      asUser((q) => q('update counterparties set name=$1, phone=$2, notes=$3, is_archived=$4 where id=$5', [r.name, r.phone, r.notes, r.is_archived, r.id])).then(() => {}),
    insertEntry: (r) => insert('ledger_entries', r, 'user_id, idempotency_key'),
    insertEntries: (rows) => insert('ledger_entries', rows, 'user_id, idempotency_key'),
    insertWallets: (rows) => insert('wallets', rows, 'id'),
    updateWallet: (r) =>
      asUser((q) => q('update wallets set name=$1, kind=$2, opening_paisa=$3, opening_on=$4, is_archived=$5 where id=$6', [r.name, r.kind, r.opening_paisa, r.opening_on, r.is_archived, r.id])).then(() => {}),
    updateNotes: (id, notes) => asUser((q) => q('update ledger_entries set notes=$1 where id=$2', [notes, id])).then(() => {}),
    async uploadReceipt({ id, user_id, entry_id, storage_path, size_bytes }) {
      if (!net.online) throw new TransientError('Network request failed');
      net.files.add(storage_path);
      await insert('receipts', { id, user_id, entry_id, storage_path, size_bytes }, 'id');
    },
    pull: (table, after, limit) =>
      asUser((q) =>
        q(
          `select to_jsonb(t) as row from ${table} t
            where $1::timestamptz is null or updated_at > $1 or (updated_at = $1 and ($2::uuid is null or id > $2))
            order by updated_at, id limit $3`,
          [after?.updated_at ?? null, after?.id ?? null, limit],
        ),
      ).then((rows) => rows.map((r) => (r as { row: never }).row)),
  };
}
