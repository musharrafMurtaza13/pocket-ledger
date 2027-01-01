'use client';
import { ENTRY_LABELS, formatDay, formatPaisa, HINTS, isMoneyIn, type LedgerEntry } from '@pocket-ledger/core';
import { useRef, useState } from 'react';
import { prepareVoid, saveEntry, saveNotes, slipUrls, uploadSlip, type EntryRow } from '@/lib/data';
import { useMe } from './AuthGuard';
import { EntryEdit } from './EntryEdit';
import { SlipField } from './SlipField';

/** Edit, slip and void for one row. An edit never changes the saved row: see EntryEdit. */
export function EntryActions({ entry, onChanged }: { entry: EntryRow; onChanged: () => void }) {
  const me = useMe();
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<'edit' | 'memo' | 'slip' | 'void'>('memo');
  const [text, setText] = useState('');
  const [slips, setSlips] = useState<string[] | null>(null);
  const [round, setRound] = useState(0); // a fresh edit form every time the dialog opens
  const [newSlip, setNewSlip] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const voidRow = useRef<LedgerEntry | null>(null); // same row on every retry

  async function open(next: typeof mode) {
    setMode(next);
    setError(null);
    setNewSlip(null);
    setRound((r) => r + 1);
    setText(next === 'memo' ? (entry.notes ?? '') : '');
    dialog.current?.showModal();
    if (next === 'slip') {
      setSlips(null);
      await slipUrls(entry.id).then(setSlips, (e: Error) => setError(e.message));
    }
  }
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
      dialog.current?.close();
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const confirmVoid = () => {
    voidRow.current ??= prepareVoid(me.userId, entry, text);
    return saveEntry({ ...voidRow.current, notes: text.trim() || null });
  };

  const locked = me.status === 'suspended';
  const title = `${ENTRY_LABELS[entry.entry_type].label}, ${formatPaisa(entry.amount_paisa)}, ${formatDay(entry.occurred_on)}`;
  return (
    <div className="flex justify-end gap-1 whitespace-nowrap no-underline">
      {entry.state === 'posted'
        ? <button className="btn-text" onClick={() => open('edit')} disabled={locked}>Edit</button>
        : <button className="btn-text" onClick={() => open('memo')} disabled={locked}>Memo</button>}
      {entry.state !== 'void_entry' && <button className="btn-text" onClick={() => open('slip')}>Slip{entry.receipt_count ? ` (${entry.receipt_count})` : ''}</button>}
      {entry.state === 'posted' && <button className="btn-text btn-danger" onClick={() => open('void')} disabled={locked}>Void</button>}

      <dialog ref={dialog} aria-label={title} className="m-auto w-[min(28rem,92vw)] rounded-xl border border-rule bg-paper p-5 text-left whitespace-normal text-ink backdrop:bg-black/50">
        <h2 className="mb-1 font-semibold">{title}</h2>
        {mode === 'edit' ? (
          <EntryEdit key={round} entry={entry} onClose={() => dialog.current?.close()} onSaved={() => { dialog.current?.close(); onChanged(); }} />
        ) : mode === 'slip' ? (
          <>
            {slips === null && !error && <p className="text-sm text-soft">Loading…</p>}
            {slips?.map((url) => <img key={url} src={url} alt="Slip" className="my-3 max-h-96 rounded border border-rule" />)}
            {slips?.length === 0 && <p className="text-sm text-soft">No slip added yet.</p>}
            {!locked && (
              <div className="mt-3">
                <SlipField label="Add a slip photo" file={newSlip} onFile={setNewSlip} disabled={busy} />
              </div>
            )}
          </>
        ) : (
          <label className="block text-sm">
            <span className="text-soft">{mode === 'void' ? HINTS.void : HINTS.notes}</span>
            <textarea className="field mt-2 min-h-20 py-2" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)}
              aria-label={mode === 'void' ? 'Reason (optional)' : 'Memo'} placeholder={mode === 'void' ? 'Reason (optional)' : ''} />
          </label>
        )}
        {error && <p role="alert" className="mt-2 text-sm text-out">{error}</p>}
        {mode !== 'edit' && <div className="mt-4 flex justify-end gap-2">
          <button className="btn-quiet" onClick={() => dialog.current?.close()}>Close</button>
          {mode === 'slip' && newSlip && <button className="btn" disabled={busy} onClick={() => run(() => uploadSlip(me.userId, entry.id, newSlip))}>Save photo</button>}
          {mode === 'memo' && <button className="btn" disabled={busy} onClick={() => run(() => saveNotes(entry.id, text.trim() || null))}>Save memo</button>}
          {mode === 'void' && <button className="btn bg-out hover:bg-out/90" disabled={busy} onClick={() => run(confirmVoid)}>Void this entry</button>}
        </div>}
      </dialog>
    </div>
  );
}

export const voidClass = (e: { state: string }) =>
  e.state === 'voided' ? 'text-soft [&_td]:line-through [&_td:has(button)]:no-underline' : e.state === 'void_entry' ? 'text-soft' : '';

/** Who or what an entry was for. */
export const entryFor = (e: EntryRow) =>
  e.entry_type === 'transfer' ? `${e.wallet_name} → ${e.to_wallet_name}` : (e.counterparty_name ?? e.category_name ?? '');

/** Green with a down arrow when money came to you, orange with an up arrow when it left, plain for your own transfers. */
export function typeLabel(e: EntryRow) {
  const live = e.state === 'posted';
  const own = e.entry_type === 'transfer';
  const came = isMoneyIn(e.entry_type);
  return (
    <span className={`inline-flex items-center gap-1 rounded-full py-0.5 pr-2.5 pl-1.5 text-xs font-semibold whitespace-nowrap ${!live || own ? 'bg-page text-soft' : came ? 'bg-in-tint text-in' : 'bg-out-tint text-out'}`}>
      <svg viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={own ? 'M1.5 4h8M7 1.5 9.5 4 7 6.5M10.5 8.5h-8M5 6 2.5 8.5 5 11' : came ? 'M6 2v8M2.5 6.5 6 10l3.5-3.5' : 'M6 10V2M2.5 5.5 6 2l3.5 3.5'} />
      </svg>
      {ENTRY_LABELS[e.entry_type].label}{e.state === 'void_entry' && ' (void)'}
    </span>
  );
}
