'use client';
import { ENTRY_LABELS, HINTS, parseRupees, toDay, type Category, type EntryType, type LedgerEntry } from '@pocket-ledger/core';
import { useRef, useState, type FormEvent } from 'react';
import { prepareEntry, saveEntry, uploadSlip } from '@/lib/data';
import { useMe } from './AuthGuard';
import { SlipField } from './SlipField';
import { Toggle } from './ui';

export function EntryForm({ types, counterpartyId, categories, onSaved }: {
  types: EntryType[]; counterpartyId?: string; categories?: Category[]; onSaved: () => void;
}) {
  const me = useMe();
  const [type, setType] = useState<EntryType>(types[0]!);
  const [categoryId, setCategoryId] = useState(categories?.[0]?.id ?? '');
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);
  const [slip, setSlip] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  // Kept after a failed send, so trying again repeats the same entry instead of adding a second one.
  const unsent = useRef<{ form: string; row: LedgerEntry } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const amount = parseRupees(String(data.get('amount')));
    if (!amount) return setMessage({ bad: true, text: 'Enter the amount in rupees, for example 50,000.' });

    const input = {
      entry_type: type,
      amount_paisa: amount,
      occurred_on: String(data.get('date')),
      counterparty_id: counterpartyId ?? null,
      category_id: type === 'expense' ? categoryId : null,
      notes: String(data.get('notes')),
    };
    const fingerprint = JSON.stringify(input);
    setBusy(true);
    setMessage(null);
    try {
      if (unsent.current?.form !== fingerprint) unsent.current = { form: fingerprint, row: prepareEntry(me.userId, input) };
      const row = unsent.current.row;
      await saveEntry(row);
      unsent.current = null;
      form.reset();
      setMessage({ bad: false, text: 'Entry saved.' });
      if (slip) {
        setSlip(null);
        try {
          await uploadSlip(me.userId, row.id, slip);
        } catch {
          setMessage({ bad: true, text: 'Entry saved, but the photo did not upload. Add it again from the table.' });
        }
      }
      onSaved();
    } catch (e) {
      setMessage({ bad: true, text: `Not saved: ${(e as Error).message}` });
    } finally {
      setBusy(false);
    }
  }

  const hint = type === 'expense' ? categories?.find((c) => c.id === categoryId)?.hint : ENTRY_LABELS[type].hint;

  return (
    <form onSubmit={submit} className="panel mb-6 grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="sm:col-span-2 lg:col-span-4">
        {types.length > 1 && <Toggle label="Entry type" value={type} onChange={setType} options={types.map((t) => [t, ENTRY_LABELS[t].label] as const)} />}
        {type === 'expense' && <p className="text-sm text-soft">{ENTRY_LABELS.expense.hint}</p>}
        {type !== 'expense' && <p className="mt-2 text-sm text-soft" aria-live="polite">{hint}</p>}
      </div>
      {type === 'expense' && (
        <label className="text-sm font-medium">Category
          <select className="field mt-1 font-normal" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            {categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <span className="mt-1 block text-xs font-normal text-soft" aria-live="polite">{hint}</span>
        </label>
      )}
      <label className="text-sm font-medium">Amount (Rs.)
        <input name="amount" inputMode="decimal" autoComplete="off" required placeholder="50,000" className="field mt-1 font-normal tabular-nums" />
      </label>
      <label className="text-sm font-medium">Date
        <input name="date" type="date" required defaultValue={toDay(new Date())} max={toDay(new Date())} className="field mt-1 font-normal" />
      </label>
      <label className="text-sm font-medium">Memo (optional)
        <input name="notes" maxLength={1000} className="field mt-1 font-normal" />
        <span className="mt-1 block text-xs font-normal text-soft">{HINTS.notes}</span>
      </label>
      <div className="sm:col-span-2">
        <SlipField label="Slip photo (optional)" file={slip} onFile={setSlip} disabled={busy} />
      </div>
      <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-4">
        <button className="btn" disabled={busy || me.status === 'suspended'}>{busy ? 'Saving…' : 'Save entry'}</button>
        {message && <p role="status" className={`text-sm ${message.bad ? 'text-out' : 'text-in'}`}>{message.text}</p>}
      </div>
    </form>
  );
}
