import {
  makeEdit, makeEntry, makeVoid, PermanentError, receiptPath,
  type Category, type EntryType, type LedgerEntry, type NewEntry, type Receipt, type Wallet,
} from '@pocket-ledger/core';
import { supabase, remote } from './supabase';

export type EntryRow = LedgerEntry & {
  counterparty_name: string | null;
  category_name: string | null;
  wallet_name: string | null;
  to_wallet_name: string | null;
  state: 'posted' | 'voided' | 'void_entry';
  receipt_count: number;
};
export type AccountRow = EntryRow & { running_balance_paisa: number };
/** One side of an entry, as seen from one bank or cash account. */
export type WalletRow = AccountRow & { wallet_delta_paisa: number };
export type WalletBalance = Wallet & { balance_paisa: number; last_entry_on: string | null };
export interface Balance {
  counterparty_id: string;
  name: string;
  phone: string | null;
  is_archived: boolean;
  balance_paisa: number;
  last_entry_on: string | null;
}
export interface AccountPeriod {
  month?: string;
  year?: number;
  counterparty_id: string;
  name: string;
  sent_paisa: number;
  returned_paisa: number;
  borrowed_paisa: number;
  repaid_paisa: number;
  net_paisa: number;
  closing_balance_paisa: number;
}
export interface ExpensePeriod {
  month?: string;
  year?: number;
  category_id: string;
  name: string;
  spent_paisa: number;
}

const PAGE = 1000; // Supabase returns at most 1000 rows per request by default.

interface Response<T> {
  data: T[] | null;
  error: { message: string; code?: string } | null;
}
/** The new code is here but its SQL file has not been run yet. */
const NOT_THERE = ['PGRST205', 'PGRST204', 'PGRST202', '42P01', '42703'];
const readable = (e: { message: string; code?: string }) =>
  new Error(e.code && NOT_THERE.includes(e.code) ? 'Database ka naya update abhi nahi chala. Supabase ke SQL Editor mein supabase/migrations ki nayi file chalayein.' : e.message);
async function all<T>(page: (from: number, to: number) => PromiseLike<unknown>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = (await page(from, from + PAGE - 1)) as Response<T>;
    if (error) throw readable(error);
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE) return rows;
  }
}

export async function dashboard(today: string) {
  const { data, error } = await supabase.rpc('dashboard_summary', { p_today: today }).single();
  if (error) throw new Error(error.message);
  return data as { cash_in_hand_paisa: number; spent_this_month_paisa: number; receivable_paisa: number; payable_paisa: number };
}

export const categories = () => all<Category>((a, b) => supabase.from('categories').select('*').order('sort_order').order('id').range(a, b));

export const balances = () =>
  all<Balance>((a, b) =>
    supabase.from('v_counterparty_balances').select('*').eq('is_archived', false).order('name').order('counterparty_id').range(a, b),
  );

export async function recentEntries(limit: number): Promise<EntryRow[]> {
  const { data, error } = await supabase.from('v_entries').select('*').eq('state', 'posted').order('recorded_at', { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return data as EntryRow[];
}

export const entriesBetween = (types: EntryType[], from: string, to: string) =>
  all<EntryRow>((a, b) =>
    supabase.from('v_entries').select('*').in('entry_type', types).gte('occurred_on', from).lte('occurred_on', to)
      .order('occurred_on', { ascending: false }).order('recorded_at', { ascending: false }).order('id', { ascending: false }).range(a, b),
  );

/** Banks and cash with what each holds now, in the order they were added. */
export const wallets = () =>
  all<WalletBalance>((a, b) => supabase.from('v_wallet_balances').select('*').order('created_at').order('kind').order('name').range(a, b));

/** Whole history of one bank or cash account, oldest first. */
export const walletLedger = (walletId: string) =>
  all<WalletRow>((a, b) =>
    supabase.from('v_wallet_ledger').select('*').eq('ledger_wallet_id', walletId)
      .order('occurred_on').order('recorded_at').order('id').range(a, b),
  );

/** Whole history of one account, oldest first, with the running balance worked out by Postgres. */
export const accountLedger = (counterpartyId: string) =>
  all<AccountRow>((a, b) =>
    supabase.from('v_account_ledger').select('*').eq('counterparty_id', counterpartyId)
      .order('occurred_on').order('recorded_at').order('id').range(a, b),
  );

export const accountPeriods = (period: 'month' | 'year') =>
  all<AccountPeriod>((a, b) =>
    supabase.from(period === 'month' ? 'v_counterparty_monthly' : 'v_counterparty_yearly').select('*')
      .order(period, { ascending: false }).order('name').order('counterparty_id').range(a, b),
  );

export const expensePeriods = (period: 'month' | 'year') =>
  all<ExpensePeriod>((a, b) =>
    supabase.from(period === 'month' ? 'v_expense_monthly' : 'v_expense_yearly').select('*')
      .order(period, { ascending: false }).order('spent_paisa', { ascending: false }).order('category_id').range(a, b),
  );

// ------------------------------------------------------------------- writes
const context = (userId: string) => ({ userId, newId: () => crypto.randomUUID(), now: () => new Date() });

/** Builds the rows once. Keep them and send the same ones again if the first try fails. */
export const prepareEntries = (userId: string, inputs: NewEntry[]) => inputs.map((input) => makeEntry(input, context(userId)));
/** One payment. Split over two banks it is two rows, and both are saved or neither is. */
export const saveEntries = (rows: LedgerEntry[]) => remote.insertEntries(rows);
export const saveEntry = (row: LedgerEntry) => remote.insertEntry(row);
export const prepareVoid = (userId: string, original: LedgerEntry, reason: string) => makeVoid(original, reason, context(userId));

export interface Edit {
  voided: LedgerEntry;
  next: LedgerEntry;
  slips: { row: Receipt; bytes: ArrayBuffer }[];
}
/**
 * Everything an edit will write. The slips are downloaded first, so if they
 * cannot be read nothing has changed yet. Use the same Edit for every retry.
 */
export async function prepareEdit(userId: string, original: EntryRow, input: NewEntry): Promise<Edit> {
  const { data, error } = await supabase.from('receipts').select('storage_path').eq('entry_id', original.id).order('created_at');
  if (error) throw new Error(error.message);
  const { voided, next } = makeEdit(original, input, context(userId));
  const slips = await Promise.all(
    data.map(async ({ storage_path }) => {
      const file = await supabase.storage.from('receipts').download(storage_path as string);
      if (file.error) throw new Error('Slip photo load nahi hui. Dobara koshish karein.');
      const id = crypto.randomUUID();
      const row = { id, user_id: userId, entry_id: next.id, storage_path: receiptPath(userId, next.id, id), size_bytes: file.data.size };
      return { row, bytes: await file.data.arrayBuffer() };
    }),
  );
  return { voided, next, slips };
}
export async function saveEdit({ voided, next }: Edit): Promise<void> {
  try {
    await remote.insertEntries([voided, next]);
  } catch (e) {
    if (e instanceof PermanentError && e.constraint === 'ledger_entries_one_reversal') {
      throw new Error('Yeh entry pehle hi badal ya void ho chuki hai. Page refresh karein.');
    }
    throw e;
  }
}
/** Gives the new entry its own copy of each slip. Safe to repeat. */
export async function saveEditSlips({ slips }: Edit): Promise<void> {
  for (const { row, bytes } of slips) await remote.uploadReceipt(row, bytes);
}

export const saveNotes = (id: string, notes: string | null) => remote.updateNotes(id, notes);

export const addAccount = (userId: string, name: string, phone: string) =>
  remote.insertCounterparty({
    id: crypto.randomUUID(), user_id: userId, name: name.trim(), phone: phone.trim() || null, notes: null, is_archived: false,
  });

export type WalletInput = Pick<Wallet, 'name' | 'kind' | 'opening_paisa' | 'opening_on'>;
export const prepareWallets = (userId: string, inputs: WalletInput[]): Wallet[] =>
  inputs.map((w) => ({ ...w, id: crypto.randomUUID(), user_id: userId, name: w.name.trim(), is_archived: false }));
const oneName = (e: unknown): never => {
  if (e instanceof PermanentError && e.constraint === 'wallets_name_idx') throw new Error('Is naam ka account pehle se hai. Doosra naam likhein.');
  throw e;
};
export const addWallets = (rows: Wallet[]) => remote.insertWallets(rows).catch(oneName);
export const updateWallet = (row: Wallet) => remote.updateWallet({ ...row, name: row.name.trim() }).catch(oneName);

export async function uploadSlip(userId: string, entryId: string, file: File) {
  const image = await compress(file);
  const id = crypto.randomUUID();
  await remote.uploadReceipt(
    { id, user_id: userId, entry_id: entryId, storage_path: receiptPath(userId, entryId, id), size_bytes: image.size },
    await image.arrayBuffer(),
  );
}

/** Redrawing the photo shrinks it and also drops hidden data such as GPS location. */
async function compress(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read this photo'))), 'image/jpeg', 0.7),
  );
}

/** Links to private files that stop working after a minute. */
export async function slipUrls(entryId: string): Promise<string[]> {
  const { data, error } = await supabase.from('receipts').select('storage_path').eq('entry_id', entryId).order('created_at');
  if (error) throw new Error(error.message);
  if (!data.length) return [];
  const signed = await supabase.storage.from('receipts').createSignedUrls(data.map((r) => r.storage_path as string), 60);
  if (signed.error) throw new Error(signed.error.message);
  return signed.data.flatMap((s) => (s.signedUrl ? [s.signedUrl] : []));
}
