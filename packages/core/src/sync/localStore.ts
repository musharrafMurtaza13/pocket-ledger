import {
  cleanNotes, makeEdit, makeEntry, makeVoid, receiptPath,
  type Category, type Counterparty, type EntryType, type LedgerEntry, type MakeContext, type NewEntry, type Receipt, type Wallet,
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
  /** Entries with the same batch are saved on the server together or not at all. */
  batch: string | null;
}

export type EntryView = LedgerEntry & {
  counterparty_name: string | null;
  category_name: string | null;
  state: 'posted' | 'voided' | 'void_entry';
  wallet_name: string | null;
  to_wallet_name: string | null;
  receipt_count: number;
  /** 1 while the entry, its memo or a slip is only on this phone. */
  is_pending: number;
  /** 1 when the server refused it. */
  is_blocked: number;
};
export type WalletBalance = Wallet & { balance_paisa: number };
export type WalletRow = EntryView & { wallet_delta_paisa: number; running_balance_paisa: number };
export interface NewSlip {
  id: string;
  localUri: string;
  sizeBytes: number;
}
/** Marks a slip that is on the server but not on this phone. The rest is its storage path. */
export const REMOTE_SLIP = 'remote:';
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
  'id, user_id, idempotency_key, entry_type, counterparty_id, category_id, amount_paisa, occurred_on, recorded_at, notes, reverses_id, wallet_id, to_wallet_id';

const ENTRY_VIEW = `
  select e.id, e.user_id, e.idempotency_key, e.entry_type, e.counterparty_id, e.category_id, e.amount_paisa,
         e.occurred_on, e.recorded_at, e.notes, e.reverses_id, e.wallet_id, e.to_wallet_id,
         w.name as wallet_name, t.name as to_wallet_name,
         c.name as counterparty_name, k.name as category_name,
         case when e.reverses_id is not null then 'void_entry'
              when exists (select 1 from entries v where v.reverses_id = e.id) then 'voided'
              else 'posted' end as state,
         (select count(*) from receipts r where r.entry_id = e.id) as receipt_count,
         exists (select 1 from outbox o where o.row_id = e.id or o.row_id in (select id from receipts where entry_id = e.id)) as is_pending,
         exists (select 1 from outbox o where o.status = 'blocked'
                    and (o.row_id = e.id or o.row_id in (select id from receipts where entry_id = e.id))) as is_blocked
    from entries e
    left join counterparties c on c.id = e.counterparty_id
    left join categories k on k.id = e.category_id
    left join wallets w on w.id = e.wallet_id
    left join wallets t on t.id = e.to_wallet_id`;
const POSTED = 'e.reverses_id is null and not exists (select 1 from entries v where v.reverses_id = e.id)';

// Every movement of every bank. A transfer appears twice, once on each side.
const WALLET_MOVES = `
  select id as entry_id, wallet_id, case when entry_type <> 'transfer' then cash_delta_paisa
         when reverses_id is null then -amount_paisa else amount_paisa end as delta from entries where wallet_id is not null
  union all
  select id, to_wallet_id, case when reverses_id is null then amount_paisa else -amount_paisa end from entries where to_wallet_id is not null`;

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
    return (await this.addEntries([{ input }]))[0]!;
  }

  /** One payment, split over two or more banks when there are several parts. Entries and slips are saved together. */
  async addEntries(parts: { input: NewEntry; slip?: NewSlip | null }[]): Promise<LedgerEntry[]> {
    const rows = parts.map((p) => makeEntry(p.input, this.ctx));
    await this.db.transaction(async (tx) => {
      await this.insertBatch(tx, rows);
      for (const [i, { slip }] of parts.entries()) if (slip) await this.insertSlip(tx, rows[i]!.id, slip);
    });
    return rows;
  }

  /**
   * Looks like an ordinary edit. Underneath, the old entry is voided and a
   * corrected one is added, and both reach the server in one request. The
   * slips go along, even those that are not on this phone.
   */
  async editEntry(entryId: string, input: NewEntry): Promise<LedgerEntry> {
    const original = await this.openEntry(entryId);
    const { voided, next } = makeEdit(original, input, this.ctx);
    const slips = await this.receipts(entryId);
    await this.db.transaction(async (tx) => {
      await this.insertBatch(tx, [voided, next]);
      for (const slip of slips) {
        await this.insertSlip(tx, next.id, { id: this.ctx.newId(), localUri: slip.local_uri ?? REMOTE_SLIP + slip.storage_path, sizeBytes: slip.size_bytes });
      }
    });
    return next;
  }

  private async openEntry(id: string): Promise<LedgerEntry> {
    const [entry] = await this.db.all<LedgerEntry>(`select ${ENTRY_COLUMNS} from entries where id = ?`, [id]);
    if (!entry) throw new Error('Entry not found');
    const [done] = await this.db.all('select 1 from entries where reverses_id = ?', [id]);
    if (done) throw new Error('This entry is already voided');
    return entry;
  }

  async voidEntry(entryId: string, reason: string | null): Promise<LedgerEntry> {
    const row = makeVoid(await this.openEntry(entryId), reason, this.ctx);
    await this.db.transaction((tx) => this.insertBatch(tx, [row]));
    return row;
  }

  private async insertBatch(tx: SqlDb, rows: LedgerEntry[]): Promise<void> {
    const batch = rows.length > 1 ? this.ctx.newId() : null;
    for (const row of rows) {
      await putEntry(tx, row);
      await enqueue(tx, 'entry.insert', row.id, batch);
    }
  }

  private async insertSlip(tx: SqlDb, entryId: string, file: NewSlip): Promise<void> {
    const row: Receipt = {
      id: file.id, user_id: this.ctx.userId, entry_id: entryId,
      storage_path: receiptPath(this.ctx.userId, entryId, file.id), size_bytes: file.sizeBytes,
    };
    await putReceipt(tx, row, file.localUri);
    await enqueue(tx, 'receipt.upload', row.id);
  }

  /** Banks are added and changed with internet on, then kept here. Entries never need it. */
  saveWallets(rows: Wallet[]): Promise<void> {
    return this.db.transaction(async (tx) => {
      for (const row of rows) await putWallet(tx, { ...row, created_at: this.ctx.now().toISOString() });
    });
  }

  async updateNotes(entryId: string, notes: string | null): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.run('update entries set notes = ? where id = ?', [cleanNotes(notes), entryId]);
      await enqueue(tx, 'entry.notes', entryId);
    });
  }

  /** `localUri` must already be in permanent app storage, not a camera cache. */
  attachReceipt(entryId: string, file: NewSlip): Promise<void> {
    return this.db.transaction((tx) => this.insertSlip(tx, entryId, file));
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

  /** Banks and cash with what each holds now, in the order they were added. */
  async wallets(): Promise<WalletBalance[]> {
    const rows = await this.db.all<WalletBalance>(
      `select w.*, w.opening_paisa + coalesce((select sum(m.delta) from (${WALLET_MOVES}) m where m.wallet_id = w.id), 0) as balance_paisa
         from wallets w order by w.created_at, w.kind, w.name`,
    );
    return rows.map((w) => ({ ...w, is_archived: Boolean(w.is_archived) }));
  }

  /** Whole history of one bank, oldest first. */
  walletLedger(walletId: string): Promise<WalletRow[]> {
    return this.db.all(
      `select v.*, m.delta as wallet_delta_paisa,
              w.opening_paisa + sum(m.delta) over (order by v.occurred_on, v.recorded_at, v.id rows unbounded preceding) as running_balance_paisa
         from (${ENTRY_VIEW} where e.wallet_id = ?1 or e.to_wallet_id = ?1) v
         join (${WALLET_MOVES}) m on m.entry_id = v.id and m.wallet_id = ?1 join wallets w on w.id = ?1
        order by v.occurred_on, v.recorded_at, v.id`,
      [walletId],
    );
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

  /** The bank or cash used last, offered first next time. */
  async lastWalletId(): Promise<string | null> {
    const [row] = await this.db.all<{ wallet_id: string }>(
      `select wallet_id from entries where wallet_id is not null and entry_type <> 'transfer' and reverses_id is null order by recorded_at desc limit 1`,
    );
    return row?.wallet_id ?? null;
  }

  recentEntries(limit: number): Promise<EntryView[]> {
    return this.db.all(`${ENTRY_VIEW} where ${POSTED} order by e.recorded_at desc limit ?`, [limit]);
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
      case 'entry.insert': {
        const rows = await this.db.all<LedgerEntry>(
          op.batch
            ? `select ${ENTRY_COLUMNS} from entries where id in (select row_id from outbox where batch = ? and kind = 'entry.insert') order by reverses_id is null, recorded_at, id`
            : `select ${ENTRY_COLUMNS} from entries where id = ?`,
          [op.batch ?? op.row_id],
        );
        return rows.length ? { kind: op.kind, rows } : null;
      }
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
    return this.db.run(`delete from outbox where ${SAME_BATCH}`, [seq]);
  }

  delayOp(seq: number, nextAttemptAt: number, error: string): Promise<void> {
    return this.db.run(
      `update outbox set attempts = attempts + 1, next_attempt_at = ?2, last_error = ?3 where ${SAME_BATCH}`,
      [seq, nextAttemptAt, error],
    );
  }

  blockOp(seq: number, error: string): Promise<void> {
    return this.db.run(
      `update outbox set attempts = attempts + 1, status = 'blocked', last_error = ?2 where ${SAME_BATCH}`,
      [seq, error],
    );
  }

  /** Gives up on an item the server keeps refusing, at the user's wish. */
  discardOp(op: OutboxOp): Promise<void> {
    return this.db.transaction(async (tx) => {
      if (op.kind === 'entry.insert') return dropEntry(tx, op.row_id);
      if (op.kind === 'receipt.upload') await tx.run('delete from receipts where id = ?', [op.row_id]);
      await tx.run('delete from outbox where seq = ?', [op.seq]);
      // The server's own text comes back with the next pull.
      if (op.kind === 'entry.notes') await tx.run(`delete from sync_cursors where table_name = 'ledger_entries'`);
    });
  }

  /** Removes a row the server refused because another device already voided the same entry. */
  discardUnsyncedEntry(entryId: string): Promise<void> {
    return this.db.transaction((tx) => dropEntry(tx, entryId));
  }

  async cursor(table: PullTable): Promise<string | null> {
    const [row] = await this.db.all<{ updated_at: string }>('select updated_at from sync_cursors where table_name = ?', [table]);
    return row?.updated_at ?? null;
  }

  /**
   * Saves one page from the server together with its cursor. Local edits still in the queue win.
   * Returns how many local changes gave way because the entry was already voided elsewhere.
   */
  applyPulled<T extends PullTable>(table: T, rows: PullRows[T][]): Promise<number> {
    return this.db.transaction(async (tx) => {
      let dropped = 0;
      for (const row of rows) {
        const queued = (await tx.all<{ kind: OpKind }>('select kind from outbox where row_id = ?', [row.id])).map((o) => o.kind);
        if (table === 'wallets') await putWallet(tx, row as PullRows['wallets']);
        if (table === 'categories') await putCategory(tx, row as PullRows['categories']);
        if (table === 'receipts') await putReceipt(tx, row as PullRows['receipts'], null);
        if (table === 'counterparties' && queued.length === 0) await putCounterparty(tx, row as PullRows['counterparties']);
        if (table === 'ledger_entries') {
          const e = row as PullRows['ledger_entries'];
          if (e.reverses_id) {
            const clash = await tx.all<{ id: string }>('select id from entries where reverses_id = ? and id <> ?', [e.reverses_id, e.id]);
            for (const c of clash) await dropEntry(tx, c.id);
            dropped += clash.length;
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
      return dropped;
    });
  }
}

// One reply answers for the whole batch.
const SAME_BATCH = 'seq = ?1 or batch = (select batch from outbox where seq = ?1)';

const enqueue = (tx: SqlDb, kind: OpKind, rowId: string, batch: string | null = null) =>
  tx.run('insert into outbox (kind, row_id, batch) values (?, ?, ?)', [kind, rowId, batch]);

/** Removes an unsent entry with everything that goes with it: the other half of its edit or split, and a void of it. */
async function dropEntry(tx: SqlDb, id: string, seen = new Set<string>()) {
  if (seen.has(id)) return;
  seen.add(id);
  const linked = await tx.all<{ id: string }>(
    `select row_id as id from outbox where batch in (select batch from outbox where row_id = ?1 and kind = 'entry.insert')
      union select id from entries where reverses_id = ?1`,
    [id],
  );
  for (const l of linked) await dropEntry(tx, l.id, seen);
  await tx.run('delete from outbox where row_id = ? or row_id in (select id from receipts where entry_id = ?)', [id, id]);
  await tx.run('delete from receipts where entry_id = ?', [id]);
  await tx.run('delete from entries where id = ?', [id]);
}

const putWallet = (tx: SqlDb, w: Wallet & { created_at: string }) =>
  tx.run(
    `insert into wallets (id, user_id, name, kind, opening_paisa, opening_on, is_archived, created_at) values (?, ?, ?, ?, ?, ?, ?, ?)
     on conflict (id) do update set name = excluded.name, kind = excluded.kind, opening_paisa = excluded.opening_paisa,
       opening_on = excluded.opening_on, is_archived = excluded.is_archived`,
    [w.id, w.user_id, w.name, w.kind, w.opening_paisa, w.opening_on, w.is_archived ? 1 : 0, w.created_at],
  );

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
    `insert into entries (${ENTRY_COLUMNS}) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     on conflict (id) do update set wallet_id = excluded.wallet_id, to_wallet_id = excluded.to_wallet_id${keepLocalNotes ? '' : ', notes = excluded.notes'}`,
    [e.id, e.user_id, e.idempotency_key, e.entry_type, e.counterparty_id, e.category_id, e.amount_paisa,
     e.occurred_on, e.recorded_at, e.notes, e.reverses_id, e.wallet_id ?? null, e.to_wallet_id ?? null],
  );

const putReceipt = (tx: SqlDb, r: Receipt, localUri: string | null) =>
  tx.run(
    `insert into receipts (id, user_id, entry_id, storage_path, size_bytes, local_uri) values (?, ?, ?, ?, ?, ?)
     on conflict (id) do nothing`,
    [r.id, r.user_id, r.entry_id, r.storage_path, r.size_bytes, localUri],
  );
