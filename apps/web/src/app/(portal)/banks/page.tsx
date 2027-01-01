'use client';
import { HINTS, parseBalance, toDay, type Wallet } from '@pocket-ledger/core';
import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { useMe } from '@/components/AuthGuard';
import { EntryForm } from '@/components/EntryForm';
import { PageTitle, Ready } from '@/components/ui';
import { WalletCards } from '@/components/WalletCards';
import { addWallets, prepareWallets, wallets, type WalletInput } from '@/lib/data';
import { useLoad } from '@/lib/useLoad';

const FIRST = [['Meezan Bank', 'bank'], ['Bank AL Habib', 'bank'], ['Cash', 'cash']] as const;
const ONE_MORE = [['', 'bank']] as const;

export default function Banks() {
  const load = useLoad('banks page', wallets);
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageTitle hint={HINTS.wallets} action={load.data?.length ? <button className="btn-quiet" aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'Add bank'}</button> : undefined}>
        Banks and cash
      </PageTitle>
      <Ready load={load}>
        {(all) => {
          const open = all.filter((w) => !w.is_archived);
          const hidden = all.filter((w) => w.is_archived);
          if (!all.length) return <WalletForm rows={FIRST} onSaved={load.reload} />;
          return (
            <>
              {adding && <WalletForm rows={ONE_MORE} onSaved={() => { setAdding(false); load.reload(); }} />}
              <WalletCards wallets={open} />
              {open.length > 1 && (
                <section>
                  <h2 className="mb-2">Transfer</h2>
                  <EntryForm types={['transfer']} onSaved={load.reload} />
                </section>
              )}
              {hidden.length > 0 && (
                <p className="text-sm text-soft">Hidden: {hidden.map((w, i) => (
                  <span key={w.id}>{i > 0 && ', '}<Link className="text-brand hover:underline" href={`/bank/?id=${w.id}`}>{w.name}</Link></span>
                ))}</p>
              )}
            </>
          );
        }}
      </Ready>
    </>
  );
}

/** Name and today's balance for one or more accounts. A row without a balance is left out. */
function WalletForm({ rows, onSaved }: { rows: readonly (readonly [string, Wallet['kind']])[]; onSaved: () => void }) {
  const me = useMe();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const unsent = useRef<{ form: string; rows: Wallet[] } | null>(null); // same rows on every retry

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const inputs: WalletInput[] = [];
    for (const i of rows.keys()) {
      const text = String(data.get(`opening${i}`)).trim();
      if (!text) continue;
      const opening = parseBalance(text);
      const name = String(data.get(`name${i}`)).trim();
      if (opening === null || !name) return setError('Naam aur balance likhein, misaal: 100,000. Balance 0 bhi ho sakta hai.');
      inputs.push({ name, kind: data.get(`kind${i}`) as Wallet['kind'], opening_paisa: opening, opening_on: String(data.get('day')) });
    }
    if (!inputs.length) return setError('Kam se kam ek account ka balance likhein.');
    const form = JSON.stringify(inputs);
    setBusy(true);
    setError(null);
    try {
      if (unsent.current?.form !== form) unsent.current = { form, rows: prepareWallets(me.userId, inputs) };
      await addWallets(unsent.current.rows);
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} className="panel mb-6 grid gap-4 p-4 sm:max-w-2xl">
      <p className="text-sm text-soft">{HINTS.walletOpening}{rows.length > 1 && ' Jo account nahi chahiye us ka balance khali chhor dein.'}</p>
      {rows.map(([name, kind], i) => (
        <div key={i} className="grid grid-cols-2 gap-3 sm:grid-cols-[2fr_1fr_2fr]">
          <label className="text-sm font-medium">Name<input name={`name${i}`} defaultValue={name} maxLength={60} className="field mt-1 font-normal" /></label>
          <label className="text-sm font-medium">Type
            <select name={`kind${i}`} defaultValue={kind} className="field mt-1 font-normal"><option value="bank">Bank</option><option value="cash">Cash</option></select>
          </label>
          <label className="col-span-2 text-sm font-medium sm:col-span-1">Opening balance (Rs.)
            <input name={`opening${i}`} inputMode="decimal" autoComplete="off" placeholder="100,000" className="field mt-1 font-normal tabular-nums" />
          </label>
        </div>
      ))}
      <label className="text-sm font-medium">Yeh balance kis tareekh ka hai?
        <input name="day" type="date" required defaultValue={toDay(new Date())} max={toDay(new Date())} className="field mt-1 block w-44 font-normal" />
      </label>
      {error && <p role="alert" className="text-sm text-out">{error}</p>}
      <button className="btn justify-self-start" disabled={busy || me.status === 'suspended'}>{busy ? 'Saving…' : 'Save'}</button>
    </form>
  );
}
