'use client';
import { ENTRY_LABELS, formatPaisa, HINTS, isMoneyIn, parseRupees, toDay, type Category, type EntryType, type LedgerEntry } from '@pocket-ledger/core';
import { useRef, useState, type FormEvent } from 'react';
import { prepareEntries, saveEntries, uploadSlip, wallets as loadWallets } from '@/lib/data';
import { useLoad } from '@/lib/useLoad';
import { useMe } from './AuthGuard';
import { SlipField } from './SlipField';
import { Toggle } from './ui';
import { BeforeTracking, lastWallet, rememberWallet, WalletSelect, walletsOn } from './WalletSelect';

/** One bank's share of a payment. Nearly always there is just one. */
interface Part {
  key: number;
  amount: string;
  walletId: string;
  slip: File | null;
}
const emptyPart = (key = 0): Part => ({ key, amount: '', walletId: '', slip: null });

export function EntryForm({ types, counterpartyId, categories, onSaved }: {
  types: EntryType[]; counterpartyId?: string; categories?: Category[]; onSaved: () => void;
}) {
  const me = useMe();
  const banks = useLoad('wallets', loadWallets);
  const [type, setType] = useState<EntryType>(types[0]!);
  const [categoryId, setCategoryId] = useState(categories?.[0]?.id ?? '');
  const [day, setDay] = useState(() => toDay(new Date()));
  const [parts, setParts] = useState<Part[]>([emptyPart()]);
  const [toWallet, setToWallet] = useState('');
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // Kept after a failed send, so trying again repeats the same entries instead of adding them twice.
  const unsent = useRef<{ form: string; rows: LedgerEntry[] } | null>(null);

  const isTransfer = type === 'transfer';
  const options = walletsOn(banks.data ?? [], day);
  const canSplit = !isTransfer && options.length > 1;
  const shown = canSplit ? parts : parts.slice(0, 1);
  const preferred = () => options.find((w) => w.id === lastWallet(me.userId))?.id ?? options[0]?.id ?? '';
  const walletOf = (p: Part, i: number) => (options.some((w) => w.id === p.walletId) ? p.walletId : i === 0 ? preferred() : '');
  const change = (partKey: number, next: Partial<Part>) => setParts((all) => all.map((p) => (p.key === partKey ? { ...p, ...next } : p)));
  const total = shown.reduce((sum, p) => sum + (parseRupees(p.amount) ?? 0), 0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const notes = String(new FormData(form).get('notes'));
    const used = shown.map((p, i) => ({ amount: parseRupees(p.amount), walletId: walletOf(p, i) || null, slip: p.slip }));
    if (used.some((p) => !p.amount)) return setMessage({ bad: true, text: 'Enter the amount in rupees, for example 50,000.' });
    if (used.length > 1 && new Set(used.map((p) => p.walletId)).size < used.length) {
      return setMessage({ bad: true, text: 'Har hissay mein alag account chunein.' });
    }
    if (isTransfer && used[0]!.walletId === toWallet) return setMessage({ bad: true, text: 'Dono taraf alag account chunein.' });

    const inputs = used.map((p) => ({
      entry_type: type,
      amount_paisa: p.amount!,
      occurred_on: day,
      counterparty_id: isTransfer ? null : (counterpartyId ?? null),
      category_id: type === 'expense' ? categoryId : null,
      wallet_id: p.walletId,
      to_wallet_id: isTransfer ? toWallet : null,
      notes,
    }));
    const fingerprint = JSON.stringify(inputs);
    setBusy(true);
    setMessage(null);
    try {
      if (unsent.current?.form !== fingerprint) unsent.current = { form: fingerprint, rows: prepareEntries(me.userId, inputs) };
      const rows = unsent.current.rows;
      await saveEntries(rows);
      unsent.current = null;
      if (used[0]!.walletId) rememberWallet(me.userId, used[0]!.walletId);
      form.reset();
      setParts([emptyPart()]);
      setDay(toDay(new Date()));
      setMessage({ bad: false, text: 'Entry saved.' });
      try {
        for (const [i, { slip }] of used.entries()) if (slip) await uploadSlip(me.userId, rows[i]!.id, slip);
      } catch {
        setMessage({ bad: true, text: 'Entry saved, but the photo did not upload. Add it again from the table.' });
      }
      onSaved();
    } catch (e) {
      setMessage({ bad: true, text: `Not saved: ${(e as Error).message}` });
    } finally {
      setBusy(false);
    }
  }

  const hint = type === 'expense' ? categories?.find((c) => c.id === categoryId)?.hint : ENTRY_LABELS[type].hint;
  const accountLabel = isMoneyIn(type) ? 'Kis account mein aaye?' : 'Kis account se?';

  return (
    <form onSubmit={submit} className="panel mb-6 grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="sm:col-span-2 lg:col-span-4">
        {types.length > 1 && <Toggle label="Entry type" value={type} onChange={setType} options={types.map((t) => [t, ENTRY_LABELS[t].label] as const)} />}
        {type === 'expense' && <p className="text-sm text-soft">{ENTRY_LABELS.expense.hint}</p>}
        {type !== 'expense' && <p className={`text-sm text-soft ${types.length > 1 ? 'mt-2' : ''}`} aria-live="polite">{hint}</p>}
      </div>
      {type === 'expense' && (
        <label className="text-sm font-medium">Category
          <select className="field mt-1 font-normal" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            {categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <span className="mt-1 block text-xs font-normal text-soft" aria-live="polite">{hint}</span>
        </label>
      )}
      <label className="text-sm font-medium">Date
        <input name="date" type="date" required value={day} max={toDay(new Date())} onChange={(e) => e.target.value && setDay(e.target.value)} className="field mt-1 font-normal" />
      </label>
      <label className={`text-sm font-medium ${type === 'expense' ? 'sm:col-span-2' : 'lg:col-span-3'}`}>Memo (optional)
        <input name="notes" maxLength={1000} className="field mt-1 font-normal" placeholder={isTransfer ? 'Misaal: Ali ko bheje, us ne cash diya' : undefined} />
        <span className="mt-1 block text-xs font-normal text-soft">{HINTS.notes}</span>
      </label>

      {shown.map((p, i) => (
        <div key={p.key} className={`grid gap-4 sm:col-span-2 sm:grid-cols-2 lg:col-span-4 lg:grid-cols-4 ${shown.length > 1 ? 'rounded-lg border border-rule p-3' : ''}`}>
          <label className="text-sm font-medium">Amount (Rs.)
            <input name="amount" inputMode="decimal" autoComplete="off" required placeholder="50,000" value={p.amount}
              onChange={(e) => change(p.key, { amount: e.target.value })} className="field mt-1 font-normal tabular-nums" />
          </label>
          {options.length > 0 && <WalletSelect label={accountLabel} value={walletOf(p, i)} onChange={(walletId) => change(p.key, { walletId })} options={options} />}
          {isTransfer && <WalletSelect label="Kis account mein?" value={options.some((w) => w.id === toWallet) ? toWallet : ''} onChange={setToWallet} options={options} />}
          <div className={isTransfer ? 'sm:col-span-2 lg:col-span-1' : 'sm:col-span-2'}>
            <SlipField label="Slip photo (optional)" file={p.slip} onFile={(slip) => change(p.key, { slip })} disabled={busy} />
          </div>
          {i > 0 && (
            <button type="button" className="btn-text btn-danger justify-self-start" disabled={busy}
              onClick={() => setParts((all) => all.filter((x) => x.key !== p.key))}>Yeh hissa hatayein</button>
          )}
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
        <button className="btn" disabled={busy || !banks.data || me.status === 'suspended'}>{busy ? 'Saving…' : 'Save entry'}</button>
        {canSplit && shown.length < options.length && (
          <button type="button" className="btn-quiet" disabled={busy} onClick={() => setParts((all) => [...all, emptyPart(all.at(-1)!.key + 1)])}>{isMoneyIn(type) ? '+ Doosre account mein bhi' : '+ Doosre account se bhi'}</button>
        )}
        {shown.length > 1 && <p className="text-sm font-semibold tabular-nums" aria-live="polite">Total {formatPaisa(total)}</p>}
        {message && <p role="status" className={`text-sm ${message.bad ? 'text-out' : 'text-in'}`}>{message.text}</p>}
        {banks.error && <p role="alert" className="text-sm text-out">{banks.error}</p>}
      </div>
      {banks.data && options.length === 0 && <div className="sm:col-span-2 lg:col-span-4"><BeforeTracking wallets={banks.data} /></div>}
    </form>
  );
}
