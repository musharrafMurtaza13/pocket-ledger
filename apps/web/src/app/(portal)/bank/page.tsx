'use client';
import { formatDay, formatMonth, formatPaisa, monthRange, parseBalance, toDay } from '@pocket-ledger/core';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { useMe } from '@/components/AuthGuard';
import { EntryActions, entryFor, typeLabel, voidClass } from '@/components/EntryActions';
import { Money, PageTitle, Ready, ShowOld, SummaryBoxes, Table } from '@/components/ui';
import { updateWallet, walletLedger, wallets, type WalletBalance, type WalletRow } from '@/lib/data';
import { useLoad } from '@/lib/useLoad';

export default function BankPage() {
  return <Suspense><Bank /></Suspense>;
}

function Bank() {
  const id = useSearchParams().get('id') ?? '';
  const [month, setMonth] = useState(toDay(new Date()).slice(0, 7));
  const [showOld, setShowOld] = useState(false);
  const load = useLoad(`bank ${id}`, async () => {
    const [all, ledger] = await Promise.all([wallets(), walletLedger(id)]);
    return { wallet: all.find((w) => w.id === id), ledger };
  });
  return (
    <>
      <p className="mb-2 text-sm"><Link className="text-brand hover:underline" href="/banks/">Banks and cash</Link></p>
      <Ready load={load}>
        {({ wallet, ledger }) => {
          if (!wallet) return <p className="panel p-4 text-sm">This account was not found.</p>;
          const { from, to } = monthRange(month);
          const live = ledger.filter((e) => e.state === 'posted');
          const sum = (rows: WalletRow[]) => rows.reduce((s, e) => s + e.wallet_delta_paisa, 0);
          const opening = wallet.opening_paisa + sum(live.filter((e) => e.occurred_on < from));
          const inMonth = ledger.filter((e) => e.occurred_on >= from && e.occurred_on <= to);
          const posted = inMonth.filter((e) => e.state === 'posted');
          const came = sum(posted.filter((e) => e.wallet_delta_paisa > 0));
          const went = -sum(posted.filter((e) => e.wallet_delta_paisa < 0));
          // Counted again without the voided pairs, so no line includes a cancelled amount.
          let running = opening;
          const rows = showOld ? inMonth : posted.map((e) => ({ ...e, running_balance_paisa: (running += e.wallet_delta_paisa) }));
          const started = wallet.opening_on <= to;
          return (
            <>
              <PageTitle hint={`Hisaab ${formatDay(wallet.opening_on)} se shuru, us waqt balance ${formatPaisa(wallet.opening_paisa)} tha.`} action={
                <label className="text-sm">Month <input type="month" className="field ml-2 w-44" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></label>
              }>{wallet.name}</PageTitle>
              {started ? (
                <>
                  <SummaryBoxes items={[
                    { label: `Closing balance, ${formatMonth(month)}`, value: formatPaisa(opening + came - went), lead: true },
                    { label: 'Opening balance', value: formatPaisa(opening) },
                    { label: 'Aaye (in)', value: formatPaisa(came), tone: 'in' },
                    { label: 'Gaye (out)', value: formatPaisa(went), tone: 'out' },
                  ]} />
                  <ShowOld count={inMonth.filter((e) => e.state === 'voided').length} value={showOld} onChange={setShowOld} />
                  <Table rows={rows} rowKey={(e) => e.id} rowClass={voidClass} empty="No entries in this month."
                    columns={[
                      { head: 'Date', cell: (e) => <span className="whitespace-nowrap">{formatDay(e.occurred_on)}</span> },
                      { head: 'Type', cell: typeLabel },
                      { head: 'For', cell: entryFor },
                      { head: 'Memo', cell: (e) => <span className="break-words">{e.notes}</span> },
                      { head: 'In', number: true, cell: (e) => <Money paisa={side(e, true)} /> },
                      { head: 'Out', number: true, cell: (e) => <Money paisa={side(e, false)} /> },
                      { head: 'Balance', number: true, cell: (e) => <Money paisa={e.running_balance_paisa} strong /> },
                      { head: 'Actions', number: true, cell: (e) => <EntryActions entry={e} onChanged={load.reload} /> },
                    ]} />
                </>
              ) : <p className="panel p-4 text-sm">Is mahine ka hisaab nahi hai, kyun ke yeh account {formatDay(wallet.opening_on)} se shuru hua.</p>}
              <WalletDetails key={`${wallet.name} ${wallet.opening_paisa} ${wallet.opening_on} ${wallet.is_archived}`} wallet={wallet} firstEntry={live[0]?.occurred_on} onSaved={load.reload} />
            </>
          );
        }}
      </Ready>
    </>
  );
}

/** A void is shown in the same column as the entry it cancels, with a minus. */
const side = (e: WalletRow, wantIn: boolean) => {
  const original = e.reverses_id ? -e.wallet_delta_paisa : e.wallet_delta_paisa;
  return original > 0 === wantIn ? (e.reverses_id ? -Math.abs(original) : Math.abs(original)) : null;
};

function WalletDetails({ wallet, firstEntry, onSaved }: { wallet: WalletBalance; firstEntry?: string; onSaved: () => void }) {
  const me = useMe();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = String(data.get('opening'));
    // An untouched figure is kept as it is, so an overdrawn one set in the database survives.
    const opening = text === formatPaisa(wallet.opening_paisa, { prefix: false }) ? wallet.opening_paisa : parseBalance(text);
    const day = String(data.get('day'));
    const hide = data.get('hidden') === 'on';
    if (opening === null) return setError('Balance rupees mein likhein, misaal: 100,000. 0 bhi ho sakta hai.');
    if (firstEntry && day > firstEntry) return setError(`Is account ki pehli entry ${formatDay(firstEntry)} ki hai. Tareekh us ke baad ki nahi ho sakti.`);
    if (hide && !wallet.is_archived && wallet.balance_paisa - wallet.opening_paisa + opening !== 0) {
      return setError('Chhupane se pehle is account ka balance 0 karein, misaal: baqi paise doosre bank mein transfer karein.');
    }
    setBusy(true);
    setError(null);
    try {
      await updateWallet({ ...wallet, name: String(data.get('name')), opening_paisa: opening, opening_on: day, is_archived: hide });
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="panel mt-6 max-w-2xl p-4">
      <summary className="cursor-pointer font-semibold">Naam ya opening balance badlein</summary>
      <form onSubmit={save} className="mt-4 grid gap-4 sm:grid-cols-3">
        <label className="text-sm font-medium">Name<input name="name" required defaultValue={wallet.name} maxLength={60} className="field mt-1 font-normal" /></label>
        <label className="text-sm font-medium">Opening balance (Rs.)
          <input name="opening" inputMode="decimal" autoComplete="off" required defaultValue={formatPaisa(wallet.opening_paisa, { prefix: false })} className="field mt-1 font-normal tabular-nums" />
        </label>
        <label className="text-sm font-medium">Is tareekh se
          <input name="day" type="date" required defaultValue={wallet.opening_on} max={toDay(new Date())} className="field mt-1 font-normal" />
        </label>
        <label className="flex items-center gap-2 text-sm sm:col-span-3"><input name="hidden" type="checkbox" defaultChecked={wallet.is_archived} />Is account ko list se chhupayein (band ho gaya)</label>
        {error && <p role="alert" className="text-sm text-out sm:col-span-3">{error}</p>}
        <button className="btn justify-self-start" disabled={busy || me.status === 'suspended'}>{busy ? 'Saving…' : 'Save changes'}</button>
      </form>
    </details>
  );
}
