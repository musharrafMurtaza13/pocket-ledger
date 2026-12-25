export type SqlValue = string | number | null;

/** One SQLite connection. The phone plugs in expo-sqlite, the tests node:sqlite. */
export interface SqlConnection {
  exec(sql: string): Promise<void>;
  run(sql: string, params: SqlValue[]): Promise<void>;
  all<T>(sql: string, params: SqlValue[]): Promise<T[]>;
}

export interface SqlDb {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlValue[]): Promise<void>;
  all<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
  /** Runs `work` atomically. Inside it, use only the `tx` it is given. */
  transaction<T>(work: (tx: SqlDb) => Promise<T>): Promise<T>;
}

/**
 * Lines up every call on one connection. Without this, a button press during a
 * sync could slip into the sync's open transaction and be rolled back with it.
 */
export function createSqlDb(conn: SqlConnection): SqlDb {
  let tail: Promise<unknown> = Promise.resolve();
  const inLine = <T>(work: () => Promise<T>): Promise<T> => {
    const next = tail.then(work);
    tail = next.catch(() => {});
    return next;
  };
  const tx: SqlDb = {
    exec: (sql) => conn.exec(sql),
    run: (sql, params = []) => conn.run(sql, params),
    all: (sql, params = []) => conn.all(sql, params),
    transaction: (work) => work(tx),
  };
  return {
    exec: (sql) => inLine(() => tx.exec(sql)),
    run: (sql, params) => inLine(() => tx.run(sql, params)),
    all: (sql, params) => inLine(() => tx.all(sql, params)),
    transaction: (work) =>
      inLine(async () => {
        await conn.exec('begin immediate');
        try {
          const value = await work(tx);
          await conn.exec('commit');
          return value;
        } catch (error) {
          await conn.exec('rollback');
          throw error;
        }
      }),
  };
}

const MIGRATIONS = [
  `
  create table categories (
    id text primary key, user_id text not null, slug text not null, name text not null,
    hint text, sort_order integer not null
  );
  create table counterparties (
    id text primary key, user_id text not null, name text not null, phone text, notes text,
    is_archived integer not null default 0
  );
  create table entries (
    id text primary key, user_id text not null, idempotency_key text not null unique,
    entry_type text not null, counterparty_id text, category_id text,
    amount_paisa integer not null check (amount_paisa > 0),
    occurred_on text not null, recorded_at text not null, notes text, reverses_id text unique,
    balance_delta_paisa integer generated always as (
      (case when entry_type in ('sent', 'repaid') then amount_paisa
            when entry_type in ('returned', 'borrowed') then -amount_paisa else 0 end)
      * (case when reverses_id is null then 1 else -1 end)) stored,
    cash_delta_paisa integer generated always as (
      (case when entry_type in ('cash_in', 'returned', 'borrowed') then amount_paisa else -amount_paisa end)
      * (case when reverses_id is null then 1 else -1 end)) stored
  );
  create index entries_account on entries (counterparty_id, occurred_on, recorded_at, id);
  create index entries_day on entries (occurred_on);
  create table receipts (
    id text primary key, user_id text not null, entry_id text not null,
    storage_path text not null, size_bytes integer not null, local_uri text
  );
  create index receipts_entry on receipts (entry_id);

  -- Pending uploads, sent in seq order. Rows are removed once the server confirms.
  create table outbox (
    seq integer primary key autoincrement,
    kind text not null check (kind in
      ('counterparty.insert', 'counterparty.update', 'entry.insert', 'entry.notes', 'receipt.upload')),
    row_id text not null,
    status text not null default 'pending' check (status in ('pending', 'blocked')),
    attempts integer not null default 0,
    next_attempt_at integer not null default 0,
    last_error text
  );
  create index outbox_row on outbox (row_id);
  create table sync_cursors (table_name text primary key, updated_at text not null);
  `,
];

export async function migrateLocalDb(db: SqlDb): Promise<void> {
  const [row] = await db.all<{ user_version: number }>('pragma user_version');
  for (let v = row?.user_version ?? 0; v < MIGRATIONS.length; v++) {
    await db.transaction(async (tx) => {
      await tx.exec(MIGRATIONS[v]!);
      await tx.exec(`pragma user_version = ${v + 1}`);
    });
  }
}
