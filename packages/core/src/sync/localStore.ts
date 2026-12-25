import {
  cleanNotes, makeEntry, makeVoid, receiptPath,
  type Category, type Counterparty, type EntryType, type LedgerEntry, type MakeContext, type NewEntry, type Receipt,
} from '../entries';
import { monthRange } from '../dates';
import type { SqlDb } from './localDb';
import type { PullRows, PullTable } from './remote';

export type OpKind = 'counterparty.insert' | 'counterparty.update' | 'entry.insert' | 'entry.notes' | 'receipt.upload';
export interface OutboxOp {
  seq: number;
  kind: OpKind;
  row_id: string;
  status: 'pending' | 'blocked';
  attempts: number;
  next_attempt_at: number;
  last_error: string | null;
}

export type EntryView = LedgerEntry & {
  counterparty_name: string | null;
  category_name: string | null;
  state: 'posted' | 'voided' | 'void_entry';
  receipt_count: number;
  is_pending: number;
};
export type AccountRow = EntryView & { running_balance_paisa: number };
export interface AccountBalance {
  id: string;
  name: string;
  phone: string | null;
  balance_paisa: number;
  last_entry_on: string | null;
}
export interface PeriodRow {
  period: string;
  name: string;
  sent_paisa: number;
  returned_paisa: number;
  borrowed_paisa: number;
  repaid_paisa: number;
  net_paisa: number;
}

const ENTRY_COLUMNS =
  'id, user_id, idempotency_key, entry_type, counterparty_id, category_id, amount_paisa, occurred_on, recorded_at, notes, reverses_id';

const ENTRY_VIEW = `
  select e.id, e.user_id, e.idempotency_key, e.entry_type, e.counterparty_id, e.category_id, e.amount_paisa,
         e.occurred_on, e.recorded_at, e.notes, e.reverses_id,
         c.name as counterparty_name, k.name as category_name,
         case when e.reverses_id is not null then 'void_entry'
              when exists (select 1 from entries v where v.reverses_id = e.id) then 'voided'
              else 'posted' end as state,
         (select count(*) from receipts r where r.entry_id = e.id) as receipt_count,
         exists (select 1 from outbox o where o.row_id = e.id) as is_pending
    from entries e
    left join counterparties c on c.id = e.counterparty_id
    left join categories k on k.id = e.category_id`;

/**
 * The phone's own ledger. Every write saves the row and its outbox record in
 * one transaction, so an entry can never exist without being queued, and the
 * screen never waits for the network.
 */
export class LocalStore {
  constructor(private readonly db: SqlDb, private readonly ctx: MakeContext) {}

  // ------------------------------------------------------------------ writes
  async addCounterparty(input: { name: string; phone?: string | null }): Promise<Counterparty> {
    const name = input.name.trim().slice(0, 80);
    if (!name) throw new Error('Name is required');
    const row: Counterparty = {
      id: this.ctx.newId(), user_id: this.ctx.userId, name,
      phone: input.phone?.trim().slice(0, 20) || null, notes: null, is_archived: false,
    };
    await this.db.transaction(async (tx) => {
      await putCounterparty(tx, row);
      await enqueue(tx, 'counterparty.insert', row.id);
    });
    return row;
  }

  async addEntry(input: NewEntry): Promise<LedgerEntry> {
    const row = makeEntry(input, this.ctx);
    await this.insertNew(row);
    return row;
  }

  async voidEntry(entryId: string, reason: string | null): Promise<LedgerEntry> {
    const [original] = await this.db.all<LedgerEntry>(`select ${ENTRY_COLUMNS} from entries where id = ?`, [entryId]);
    if (!original) throw new Error('Entry not found');
    const [done] = await this.db.all('select 1 from entries where reverses_id = ?', [entryId]);
    if (done) throw new Error('This entry is already voided');
    const row = makeVoid(original, reason, this.ctx);
    await this.insertNew(row);
    return row;
  }

  private insertNew(row: LedgerEntry): Promise<void> {
    return this.db.transaction(async (tx) => {
      await putEntry(tx, row);
      await enqueue(tx, 'entry.insert', row.id);
    });
  }

  async updateNotes(entryId: string, notes: string | null): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.run('update entries set notes = ? where id = ?', [cleanNotes(notes), entryId]);
      await enqueue(tx, 'entry.notes', entryId);
    });
  }

  /** `localUri` must already be in permanent app storage, not a camera cache. */
  async attachReceipt(entryId: string, file: { id: string; localUri: string; sizeBytes: number }): Promise<void> {
    const row: Receipt = {
      id: file.id, user_id: this.ctx.userId, entry_id: entryId,
      storage_path: receiptPath(this.ctx.userId, entryId, file.id), size_bytes: file.sizeBytes,
    };
    await this.db.transaction(async (tx) => {
      await putReceipt(tx, row, file.localUri);
      await enqueue(tx, 'receipt.upload', row.id);
    });
  }

  // ------------------------------------------------------------------- reads
  async dashboard(today: string) {
    const { from, to } = monthRange(today);
    const [row] = await this.db.all<{ cash: number; spent: number; receivable: number; payable: number }>(
      `with b as (select sum(balance_delta_paisa) as bal from entries where counterparty_id is not null group by counterparty_id)
       select (select coalesce(sum(cash_delta_paisa), 0) from entries) as cash,
              (select coalesce(-sum(cash_delta_paisa), 0) from entries
                where entry_type = 'expense' and occurred_on between ? and ?) as spent,
              (select coalesce(sum(bal), 0) from b where bal > 0) as receivable,
              (select coalesce(-sum(bal), 0) from b where bal < 0) as payable`,
      [from, to],
    );
    return row!;
  }

  categories(): Promise<Category[]> {
    return this.db.all('select * from categories order by sort_order, name');
  }

  accounts(): Promise<AccountBalance[]> {
    return this.db.all(
      `select c.id, c.name, c.phone, coalesce(sum(e.balance_delta_paisa), 0) as balance_paisa, max(e.occurred_on) as last_entry_on
         from counterparties c left join entries e on e.counterparty_id = c.id
        where c.is_archived = 0 group by c.id order by c.name collate nocase`,
    );
  }

  /** Oldest first, with the running balance on every line, optionally up to a day. */
  accountLedger(counterpartyId: string, upTo = '9999-12-31'): Promise<AccountRow[]> {
    return this.db.all(
      `select v.*, sum(e.balance_delta_paisa) over (order by v.occurred_on, v.recorded_at, v.id rows unbounded preceding) as running_balance_paisa
         from (${ENTRY_VIEW} where e.counterparty_id = ? and e.occurred_on <= ?) v join entries e on e.id = v.id
        order by v.occurred_on, v.recorded_at, v.id`,
      [counterpartyId, upTo],
    );
  }

  entriesBetween(types: EntryType[], from: string, to: string): Promise<EntryView[]> {
    return this.db.all(
      `${ENTRY_VIEW} where e.entry_type in (${types.map(() => '?').join(',')}) and e.occurred_on between ? and ?
        order by e.occurred_on desc, e.recorded_at desc, e.id desc`,
      [...types, from, to],
    );
  }

  recentEntries(limit: number): Promise<EntryView[]> {
    return this.db.all(`${ENTRY_VIEW} order by e.recorded_at desc limit ?`, [limit]);
  }

  async entry(id: string): Promise<EntryView | null> {
    return (await this.db.all<EntryView>(`${ENTRY_VIEW} where e.id = ?`, [id]))[0] ?? null;
  }

  receipts(entryId: string): Promise<(Receipt & { local_uri: string | null })[]> {
    return this.db.all('select * from receipts where entry_id = ?', [entryId]);
  }

  accountSummary(period: 'month' | 'year'): Promise<PeriodRow[]> {
    return this.db.all(
      `select substr(e.occurred_on, 1, ?) as period, c.name,
              sum(case when entry_type = 'sent' then balance_delta_paisa else 0 end) as sent_paisa,
              sum(case when entry_type = 'returned' then -balance_delta_paisa else 0 end) as returned_paisa,
              sum(case when entry_type = 'borrowed' then -balance_delta_paisa else 0 end) as borrowed_paisa,
              sum(case when entry_type = 'repaid' then balance_delta_paisa else 0 end) as repaid_paisa,
              sum(balance_delta_paisa) as net_paisa
         from entries e join counterparties c on c.id = e.counterparty_id
        group by 1, c.id order by 1 desc, c.name collate nocase`,
      [period === 'month' ? 7 : 4],
    );
  }

  expenseSummary(period: 'month' | 'year'): Promise<{ period: string; name: string; spent_paisa: number }[]> {
    return this.db.all(
      `select substr(e.occurred_on, 1, ?) as period, k.name, -sum(cash_delta_paisa) as spent_paisa
         from entries e join categories k on k.id = e.category_id
        where e.entry_type = 'expense' group by 1, k.id order by 1 desc, spent_paisa desc`,
      [period === 'month' ? 7 : 4],
    );
  }

  // ------------------------------------------------------------ sync plumbing
  async outboxCounts(): Promise<{ pending: number; blocked: number }> {
    const [row] = await this.db.all<{ pending: number; blocked: number }>(
      `select count(case status when 'pending' then 1 end) as pending, count(case status when 'blocked' then 1 end) as blocked from outbox`,
    );
    return row!;
  }

  blockedOps(): Promise<OutboxOp[]> {
    return this.db.all(`select * from outbox where status = 'blocked' order by seq`);
  }

  /** Puts blocked items back in the queue and clears every waiting period. */
  async retryNow(options: { includeBlocked: boolean }): Promise<void> {
    await this.db.run(
      `update outbox set next_attempt_at = 0, status = 'pending' ${options.includeBlocked ? '' : `where status = 'pending'`}`,
    );
  }

  /**
   * Next item to send. Photos wait until all other data is through, and a
   * photo is held back while its entry has not reached the server.
   */
  async nextOp(lane: 'data' | 'media'): Promise<OutboxOp | null> {
    const [op] = await this.db.all<OutboxOp>(
      lane === 'data'
        ? `select * from outbox where status = 'pending' and kind <> 'receipt.upload' order by seq limit 1`
        : `select o.* from outbox o join receipts r on r.id = o.row_id
            where o.status = 'pending' and o.kind = 'receipt.upload'
              and not exists (select 1 from outbox p where p.row_id = r.entry_id and p.kind = 'entry.insert')
            order by o.next_attempt_at, o.seq limit 1`,
    );
    return op ?? null;
  }

  async rowFor(op: OutboxOp) {
    const one = async <T>(sql: string) => (await this.db.all<T>(sql, [op.row_id]))[0] ?? null;
    switch (op.kind) {
      case 'counterparty.insert':
      case 'counterparty.update': {
        const row = await one<Counterparty>('select * from counterparties where id = ?');
        return row && { kind: op.kind, row: { ...row, is_archived: Boolean(row.is_archived) } };
      }
      case 'entry.insert':
      case 'entry.notes': {
        const row = await one<LedgerEntry>(`select ${ENTRY_COLUMNS} from entries where id = ?`);
        return row && { kind: op.kind, row };
      }
      case 'receipt.upload': {
        const row = await one<Receipt & { local_uri: string | null }>('select * from receipts where id = ?');
        return row && { kind: op.kind, row };
      }
    }
  }

  completeOp(seq: number): Promise<void> {
    return this.db.run('delete from outbox where seq = ?', [seq]);
  }

  delayOp(seq: number, nextAttemptAt: number, error: string): Promise<void> {
    return this.db.run(
      'update outbox set attempts = attempts + 1, next_attempt_at = ?, last_error = ? where seq = ?',
      [nextAttemptAt, error, seq],
    );
  }

  blockOp(seq: number, error: string): Promise<void> {
    return this.db.run(
      `update outbox set attempts = attempts + 1, status = 'blocked', last_error = ? where seq = ?`,
      [error, seq],
    );
  }

  /** Removes a row the server refused because another device already voided the same entry. */
  discardUnsyncedEntry(entryId: string): Promise<void> {
    return this.db.transaction((tx) => dropEntry(tx, entryId));
  }

  async cursor(table: PullTable): Promise<string | null> {
    const [row] = await this.db.all<{ updated_at: string }>('select updated_at from sync_cursors where table_name = ?', [table]);
    return row?.updated_at ?? null;
  }

  /** Saves one page from the server together with its cursor. Local edits still in the queue win. */
  applyPulled<T extends PullTable>(table: T, rows: PullRows[T][]): Promise<void> {
    return this.db.transaction(async (tx) => {
      for (const row of rows) {
        const queued = (await tx.all<{ kind: OpKind }>('select kind from outbox where row_id = ?', [row.id])).map((o) => o.kind);
        if (table === 'categories') await putCategory(tx, row as PullRows['categories']);
        if (table === 'receipts') await putReceipt(tx, row as PullRows['receipts'], null);
        if (table === 'counterparties' && queued.length === 0) await putCounterparty(tx, row as PullRows['counterparties']);
        if (table === 'ledger_entries') {
          const e = row as PullRows['ledger_entries'];
          if (e.reverses_id) {
            const clash = await tx.all<{ id: string }>('select id from entries where reverses_id = ? and id <> ?', [e.reverses_id, e.id]);
            for (const c of clash) await dropEntry(tx, c.id);
          }
          // One timestamp format everywhere, or text sorting in SQLite would break.
          await putEntry(tx, { ...e, recorded_at: new Date(e.recorded_at).toISOString() }, queued.length > 0);
        }
      }
      const last = rows.at(-1);
      if (last) {
        await tx.run(
          'insert into sync_cursors (table_name, updated_at) values (?, ?) on conflict (table_name) do update set updated_at = excluded.updated_at',
          [table, last.updated_at],
        );
      }
    });
  }
}

const enqueue = (tx: SqlDb, kind: OpKind, rowId: string) =>
  tx.run('insert into outbox (kind, row_id) values (?, ?)', [kind, rowId]);

async function dropEntry(tx: SqlDb, id: string) {
  await tx.run('delete from outbox where row_id = ? or row_id in (select id from receipts where entry_id = ?)', [id, id]);
  await tx.run('delete from receipts where entry_id = ?', [id]);
  await tx.run('delete from entries where id = ?', [id]);
}

const putCategory = (tx: SqlDb, c: Category) =>
  tx.run(
    `insert into categories (id, user_id, slug, name, hint, sort_order) values (?, ?, ?, ?, ?, ?)
     on conflict (id) do update set name = excluded.name, hint = excluded.hint, sort_order = excluded.sort_order`,
    [c.id, c.user_id, c.slug, c.name, c.hint, c.sort_order],
  );

const putCounterparty = (tx: SqlDb, c: Counterparty) =>
  tx.run(
    `insert into counterparties (id, user_id, name, phone, notes, is_archived) values (?, ?, ?, ?, ?, ?)
     on conflict (id) do update set name = excluded.name, phone = excluded.phone, notes = excluded.notes, is_archived = excluded.is_archived`,
    [c.id, c.user_id, c.name, c.phone, c.notes, c.is_archived ? 1 : 0],
  );

const putEntry = (tx: SqlDb, e: LedgerEntry, keepLocalNotes = false) =>
  tx.run(
    `insert into entries (${ENTRY_COLUMNS}) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     on conflict (id) do ${keepLocalNotes ? 'nothing' : 'update set notes = excluded.notes'}`,
    [e.id, e.user_id, e.idempotency_key, e.entry_type, e.counterparty_id, e.category_id, e.amount_paisa,
     e.occurred_on, e.recorded_at, e.notes, e.reverses_id],
  );

const putReceipt = (tx: SqlDb, r: Receipt, localUri: string | null) =>
  tx.run(
    `insert into receipts (id, user_id, entry_id, storage_path, size_bytes, local_uri) values (?, ?, ?, ?, ?, ?)
     on conflict (id) do nothing`,
    [r.id, r.user_id, r.entry_id, r.storage_path, r.size_bytes, localUri],
  );
