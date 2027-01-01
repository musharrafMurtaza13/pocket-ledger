import type { SupabaseClient } from '@supabase/supabase-js';
import type { Category, Counterparty, LedgerEntry, Receipt, Wallet } from '../entries';

/** Worth retrying: no signal, server busy, session being refreshed. */
export class TransientError extends Error {}

/** The app is newer than the database: a SQL file has not been run yet. Nothing is lost, it just waits. */
export class ServerBehindError extends TransientError {}
const NOT_THERE = ['PGRST205', 'PGRST204', 'PGRST202', '42P01', '42703'];

/** Retrying the same request will fail the same way. */
export class PermanentError extends Error {
  constructor(message: string, readonly code: string, readonly constraint?: string) {
    super(message);
  }
}

export type PullTable = 'wallets' | 'categories' | 'counterparties' | 'ledger_entries' | 'receipts';
export type Pulled<T> = T & { updated_at: string };
export interface PullRows {
  wallets: Pulled<Wallet & { created_at: string }>;
  categories: Pulled<Category>;
  counterparties: Pulled<Counterparty>;
  ledger_entries: Pulled<LedgerEntry>;
  receipts: Pulled<Receipt>;
}
export interface Cursor {
  updated_at: string;
  /** Absent on the first page, where the bound is inclusive. */
  id?: string;
}

/** Every network call the clients make for ledger data. The web portal uses it directly. */
export interface Remote {
  insertCounterparty(row: Counterparty): Promise<void>;
  updateCounterparty(row: Counterparty): Promise<void>;
  insertEntry(row: LedgerEntry): Promise<void>;
  /** All rows are saved or none is. Used for an edit and for one payment split over two banks. */
  insertEntries(rows: LedgerEntry[]): Promise<void>;
  insertWallets(rows: Wallet[]): Promise<void>;
  updateWallet(row: Wallet): Promise<void>;
  updateNotes(entryId: string, notes: string | null): Promise<void>;
  uploadReceipt(row: Receipt, bytes: ArrayBuffer): Promise<void>;
  pull<T extends PullTable>(table: T, after: Cursor | null, limit: number): Promise<PullRows[T][]>;
}

const COLUMNS: Record<PullTable, string> = {
  wallets: 'id,user_id,name,kind,opening_paisa,opening_on,is_archived,created_at,updated_at',
  categories: 'id,user_id,slug,name,hint,sort_order,updated_at',
  counterparties: 'id,user_id,name,phone,notes,is_archived,updated_at',
  ledger_entries:
    'id,user_id,idempotency_key,entry_type,counterparty_id,category_id,amount_paisa,occurred_on,recorded_at,notes,reverses_id,wallet_id,to_wallet_id,updated_at',
  receipts: 'id,user_id,entry_id,storage_path,size_bytes,updated_at',
};

interface Result {
  error: { message: string; code?: string } | null;
  status: number;
}

function check({ error, status }: Result): void {
  if (!error) return;
  if (status === 0 || status === 401 || status === 408 || status === 429 || status >= 500) {
    throw new TransientError(error.message);
  }
  if (error.code && NOT_THERE.includes(error.code)) throw new ServerBehindError(error.message);
  throw new PermanentError(error.message, error.code ?? String(status), /constraint "([^"]+)"/.exec(error.message)?.[1]);
}

export function createRemote(supabase: SupabaseClient): Remote {
  return {
    // Inserts use ON CONFLICT DO NOTHING, so sending the same row again after a
    // lost response is safe and changes nothing.
    async insertCounterparty({ id, user_id, name, phone, notes, is_archived }) {
      check(
        await supabase
          .from('counterparties')
          .upsert({ id, user_id, name, phone, notes, is_archived }, { onConflict: 'id', ignoreDuplicates: true }),
      );
    },
    async updateCounterparty({ id, name, phone, notes, is_archived }) {
      check(await supabase.from('counterparties').update({ name, phone, notes, is_archived }).eq('id', id));
    },
    async insertEntry(row) {
      check(
        await supabase
          .from('ledger_entries')
          .upsert(row, { onConflict: 'user_id,idempotency_key', ignoreDuplicates: true }),
      );
    },
    async insertEntries(rows) {
      // One request is one INSERT, so Postgres keeps it all or nothing.
      check(
        await supabase
          .from('ledger_entries')
          .upsert(rows, { onConflict: 'user_id,idempotency_key', ignoreDuplicates: true }),
      );
    },
    async insertWallets(rows) {
      check(await supabase.from('wallets').upsert(rows, { onConflict: 'id', ignoreDuplicates: true }));
    },
    async updateWallet({ id, name, kind, opening_paisa, opening_on, is_archived }) {
      check(await supabase.from('wallets').update({ name, kind, opening_paisa, opening_on, is_archived }).eq('id', id));
    },
    async updateNotes(entryId, notes) {
      check(await supabase.from('ledger_entries').update({ notes }).eq('id', entryId));
    },
    // File first, then the row, so a receipt row never points at a missing file.
    async uploadReceipt({ id, user_id, entry_id, storage_path, size_bytes }, bytes) {
      const { error } = await supabase.storage
        .from('receipts')
        .upload(storage_path, bytes, { contentType: 'image/jpeg', upsert: false });
      if (error) {
        const e = error as { message: string; status?: number; statusCode?: string };
        const alreadyThere = e.statusCode === '409' || /already exists/i.test(e.message);
        if (!alreadyThere) check({ error: { message: e.message, code: e.statusCode }, status: e.status ?? 0 });
      }
      check(
        await supabase
          .from('receipts')
          .upsert({ id, user_id, entry_id, storage_path, size_bytes }, { onConflict: 'id', ignoreDuplicates: true }),
      );
    },
    async pull(table, after, limit) {
      let query = supabase.from(table).select(COLUMNS[table]);
      if (after?.id) {
        query = query.or(`updated_at.gt."${after.updated_at}",and(updated_at.eq."${after.updated_at}",id.gt.${after.id})`);
      } else if (after) {
        query = query.gte('updated_at', after.updated_at);
      }
      const result = await query.order('updated_at').order('id').limit(limit);
      check(result);
      return (result.data ?? []) as never;
    },
  };
}
