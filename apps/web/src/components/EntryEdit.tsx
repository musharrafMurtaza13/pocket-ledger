'use client';
import { cleanNotes, ENTRY_LABELS, formatPaisa, HINTS, isMoneyIn, parseRupees, toDay, type EntryType, type NewEntry } from '@pocket-ledger/core';
import { useRef, useState, type FormEvent } from 'react';
import { categories, prepareEdit, saveEdit, saveEditSlips, saveNotes, wallets, type Edit, type EntryRow } from '@/lib/data';
import { useLoad } from '@/lib/useLoad';
import { useMe } from './AuthGuard';
import { Toggle } from './ui';
import { WalletSelect, walletsOn } from './WalletSelect';

const ACCOUNT_TYPES: EntryType[] = ['sent', 'returned', 'borrowed', 'repaid'];

/**
 * Feels like an ordinary edit. Underneath, the old entry is voided and a
 * corrected one is added in a single step, so history and totals stay true.
 * A change to the memo alone is saved on the entry itself.
 */
export function EntryEdit({ entry, onSaved, onClose }: { entry: EntryRow; onSaved: () => void; onClose: () => void }) {
  const me = useMe();
  const [type, setType] = useState(entry.entry_type);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [slipsLeft, setSlipsLeft] = useState(false); // entry is saved, photos are not yet
  const edit = useRef<{ form: string; plan: Edit } | null>(null); // same rows on every retry
  const [day, setDay] = useState(entry.occurred_on);
  const [walletId, setWalletId] = useState(entry.wallet_id ?? '');
  const [toWalletId, setToWalletId] = useState(entry.to_wallet_id ?? '');
  const isTransfer = entry.entry_type === 'transfer';
  const isExpense = entry.entry_type === 'expense';
  const cats = useLoad(`edit categories ${isExpense}`, async () => (isExpense ? categories() : []));
  const banks = useLoad('edit wallets', wallets);
  // A bank that was not being tracked yet on the chosen day cannot take the entry.
  const options = walletsOn(banks.data ?? [], day, [entry.wallet_id, entry.to_wallet_id]);
  const listed = (id: string) => (options.some((w) => w.id === id) ? id : '');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(null);
    setBusy(true);
    try {
      if (!slipsLeft) {
        const amount = parseRupees(String(data.get('amount')));
        if (!amount) throw new Error('Raqam rupees mein likhein, misaal: 50,000');
        if (isTransfer && walletId === toWalletId) throw new Error('Dono taraf alag account chunein.');
        const input: NewEntry = {
          entry_type: type,
          amount_paisa: amount,
          occurred_on: day,
          counterparty_id: entry.counterparty_id,
          category_id: isExpense ? String(data.get('category') ?? entry.category_id) : null,
          wallet_id: listed(walletId) || null,
          to_wallet_id: isTransfer ? listed(toWalletId) || null : null,
          notes: cleanNotes(String(data.get('notes'))),
        };
        const onlyMemo =
          type === entry.entry_type && amount === entry.amount_paisa && input.occurred_on === entry.occurred_on && input.category_id === entry.category_id &&
          input.wallet_id === (entry.wallet_id ?? null) && input.to_wallet_id === (entry.to_wallet_id ?? null);
        if (onlyMemo) {
          if (input.notes !== entry.notes) await saveNotes(entry.id, input.notes ?? null);
          return onSaved();
        }
        const form = JSON.stringify(input);
        if (edit.current?.form !== form) edit.current = { form, plan: await prepareEdit(me.userId, entry, input) };
        await saveEdit(edit.current.plan);
      }
      try {
        await saveEditSlips(edit.current!.plan);
      } catch {
        setSlipsLeft(true);
        throw new Error('Entry update ho gayi, lekin slip photo abhi nahi lagi. Dobara koshish karein.');
      }
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 text-sm">
      <p className="text-soft">{HINTS.edit}</p>
      <fieldset disabled={busy || slipsLeft} className="grid gap-3">
        {ACCOUNT_TYPES.includes(entry.entry_type) && (
          <div>
            <Toggle label="Entry type" value={type} onChange={setType} options={ACCOUNT_TYPES.map((t) => [t, ENTRY_LABELS[t].label] as const)} />
            <p className="mt-1 text-xs text-soft">{ENTRY_LABELS[type].hint}</p>
          </div>
        )}
        {isExpense && (
          <label className="font-medium">Category
            {/* Shown once the list is here, so the current category is the one selected. */}
            {cats.data
              ? <select name="category" defaultValue={entry.category_id ?? ''} className="field mt-1 font-normal">
                  {cats.data.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              : <span className="mt-1 block font-normal text-soft">{entry.category_name}</span>}
          </label>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className="font-medium">Amount (Rs.)
            <input name="amount" inputMode="decimal" autoComplete="off" required defaultValue={formatPaisa(entry.amount_paisa, { prefix: false })} className="field mt-1 font-normal tabular-nums" />
          </label>
          <label className="font-medium">Date
            <input name="date" type="date" required value={day} onChange={(e) => e.target.value && setDay(e.target.value)} max={toDay(new Date())} className="field mt-1 font-normal" />
          </label>
          {options.length > 0 && (
            <WalletSelect label={isMoneyIn(type) ? 'Kis account mein aaye?' : 'Kis account se?'} value={listed(walletId)} onChange={setWalletId}
              options={options} blank={entry.wallet_id ? undefined : 'Koi nahi (purani entry)'} />
          )}
          {isTransfer && <WalletSelect label="Kis account mein?" value={listed(toWalletId)} onChange={setToWalletId} options={options} />}
        </div>
        <label className="font-medium">Memo (optional)
          <textarea name="notes" maxLength={1000} defaultValue={entry.notes ?? ''} className="field mt-1 min-h-20 py-2 font-normal" />
        </label>
      </fieldset>
      {banks.error && <p role="alert" className="text-out">{banks.error}</p>}
      {error && <p role="alert" className="text-out">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-quiet" onClick={slipsLeft ? onSaved : onClose}>Close</button>
        <button className="btn" disabled={busy || !banks.data}>{busy ? 'Saving…' : slipsLeft ? 'Try photo again' : 'Save changes'}</button>
      </div>
    </form>
  );
}
