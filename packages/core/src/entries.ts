export type EntryType = 'expense' | 'sent' | 'returned' | 'borrowed' | 'repaid' | 'cash_in' | 'transfer';
export type AccountEntryType = Exclude<EntryType, 'expense' | 'cash_in' | 'transfer'>;

/** The columns a client sends. Everything else on the row belongs to the server. */
export interface LedgerEntry {
  id: string;
  user_id: string;
  idempotency_key: string;
  entry_type: EntryType;
  counterparty_id: string | null;
  category_id: string | null;
  amount_paisa: number;
  occurred_on: string;
  recorded_at: string;
  notes: string | null;
  reverses_id: string | null;
  /** Bank or cash the money left from or came into. */
  wallet_id?: string | null;
  /** Transfers only: the bank or cash the money went into. */
  to_wallet_id?: string | null;
}

/** A bank account or cash in hand. */
export interface Wallet {
  id: string;
  user_id: string;
  name: string;
  kind: 'bank' | 'cash';
  /** What it held at the start of opening_on. Entries before that day are already in here. */
  opening_paisa: number;
  opening_on: string;
  is_archived: boolean;
}

export interface Counterparty {
  id: string;
  user_id: string;
  name: string;
  phone: string | null;
  notes: string | null;
  is_archived: boolean;
}

export interface Category {
  id: string;
  user_id: string;
  slug: string;
  name: string;
  hint: string | null;
  sort_order: number;
}

export interface Receipt {
  id: string;
  user_id: string;
  entry_id: string;
  storage_path: string;
  size_bytes: number;
}

export interface NewEntry {
  entry_type: EntryType;
  amount_paisa: number;
  occurred_on: string;
  counterparty_id?: string | null;
  category_id?: string | null;
  wallet_id?: string | null;
  to_wallet_id?: string | null;
  notes?: string | null;
}

export interface MakeContext {
  userId: string;
  newId: () => string;
  now: () => Date;
}

export const cleanNotes = (notes: string | null | undefined): string | null => notes?.trim().slice(0, 1000) || null;

const MONEY_IN: EntryType[] = ['cash_in', 'returned', 'borrowed'];
/** True when this kind of entry brings money to me. */
export const isMoneyIn = (type: EntryType): boolean => MONEY_IN.includes(type);

export function makeEntry(input: NewEntry, ctx: MakeContext): LedgerEntry {
  const isTransfer = input.entry_type === 'transfer';
  const needsAccount = !isTransfer && input.entry_type !== 'expense' && input.entry_type !== 'cash_in';
  if (!Number.isSafeInteger(input.amount_paisa) || input.amount_paisa <= 0) throw new Error('Amount must be more than zero');
  if (needsAccount !== Boolean(input.counterparty_id)) throw new Error('Choose an account for this entry');
  if ((input.entry_type === 'expense') !== Boolean(input.category_id)) throw new Error('Choose a category for this expense');
  if (isTransfer !== Boolean(input.to_wallet_id) || (isTransfer && !input.wallet_id)) throw new Error('Choose both accounts for this transfer');
  if (isTransfer && input.wallet_id === input.to_wallet_id) throw new Error('Choose two different accounts');
  return {
    id: ctx.newId(),
    user_id: ctx.userId,
    idempotency_key: ctx.newId(),
    entry_type: input.entry_type,
    counterparty_id: input.counterparty_id ?? null,
    category_id: input.category_id ?? null,
    amount_paisa: input.amount_paisa,
    occurred_on: input.occurred_on,
    recorded_at: ctx.now().toISOString(),
    notes: cleanNotes(input.notes),
    reverses_id: null,
    wallet_id: input.wallet_id ?? null,
    to_wallet_id: input.to_wallet_id ?? null,
  };
}

/**
 * The mirror row that cancels an entry. It keeps the original date, so a typo
 * fixed in January does not leave December wrong and January negative.
 * recorded_at says when the void really happened.
 */
export function makeVoid(original: LedgerEntry, reason: string | null, ctx: MakeContext): LedgerEntry {
  if (original.reverses_id) throw new Error('A void entry cannot itself be voided');
  return {
    id: ctx.newId(),
    user_id: original.user_id,
    idempotency_key: ctx.newId(),
    entry_type: original.entry_type,
    counterparty_id: original.counterparty_id,
    category_id: original.category_id,
    amount_paisa: original.amount_paisa,
    occurred_on: original.occurred_on,
    recorded_at: ctx.now().toISOString(),
    notes: cleanNotes(reason),
    reverses_id: original.id,
    wallet_id: original.wallet_id ?? null,
    to_wallet_id: original.to_wallet_id ?? null,
  };
}

/**
 * An edit: a void for the old entry and a corrected new one. Save both together
 * with Remote.insertEntries. If the date is unchanged the new entry keeps its
 * place within the day; created_at on the server still shows when it was made.
 */
export function makeEdit(original: LedgerEntry, input: NewEntry, ctx: MakeContext): { voided: LedgerEntry; next: LedgerEntry } {
  const voided = makeVoid(original, 'Edited', ctx);
  const next = makeEntry(input, ctx);
  if (next.occurred_on === original.occurred_on) next.recorded_at = original.recorded_at;
  return { voided, next };
}

/** Positive: they owe me. Negative: I owe them. Same rule as the generated column in SQL. */
export function balanceDelta(e: Pick<LedgerEntry, 'entry_type' | 'amount_paisa' | 'reverses_id'>): number {
  const sign = e.reverses_id ? -1 : 1;
  if (e.entry_type === 'sent' || e.entry_type === 'repaid') return sign * e.amount_paisa;
  if (e.entry_type === 'returned' || e.entry_type === 'borrowed') return -sign * e.amount_paisa;
  return 0;
}

/** Same order as v_account_ledger in SQL: day, then time recorded, then id. */
export function byLedgerOrder(a: LedgerEntry, b: LedgerEntry): number {
  return (
    cmp(a.occurred_on, b.occurred_on) ||
    Date.parse(a.recorded_at) - Date.parse(b.recorded_at) ||
    cmp(a.id, b.id)
  );
}
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export const receiptPath = (userId: string, entryId: string, receiptId: string) =>
  `${userId}/${entryId}/${receiptId}.jpg`;
