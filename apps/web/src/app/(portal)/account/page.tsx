'use client';
import { balanceCaption, balanceDelta, buildStatement, formatDay, formatPaisa, HINTS, monthRange, toDay } from '@pocket-ledger/core';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useMe } from '@/components/AuthGuard';
import { EntryActions, typeLabel, voidClass } from '@/components/EntryActions';
import { EntryForm } from '@/components/EntryForm';
import { Money, PageTitle, Ready, ShowOld, SummaryBoxes, Table } from '@/components/ui';
import { accountLedger, balances, type AccountRow } from '@/lib/data';
import { downloadStatement, shareStatement, type ShareOutcome } from '@/lib/statementPdf';
import { useLoad } from '@/lib/useLoad';

export default function AccountPage() {
  return <Suspense><Account /></Suspense>;
}

function Account() {
  const id = useSearchParams().get('id') ?? '';
  const [upTo, setUpTo] = useState(toDay(new Date()));
  const [showOld, setShowOld] = useState(false);
  const load = useLoad(`account ${id}`, async () => {
    const [accounts, ledger] = await Promise.all([balances(), accountLedger(id)]);
    return { account: accounts.find((a) => a.counterparty_id === id), ledger };
  });
  return (
    <>
      <p className="mb-2 text-sm"><Link className="text-brand hover:underline" href="/accounts/">All accounts</Link></p>
      <Ready load={load}>
        {({ account, ledger }) => {
          if (!account) return <p className="panel p-4 text-sm">This account was not found.</p>;
          const shown = ledger.filter((e) => e.occurred_on <= upTo);
          const balance = shown.at(-1)?.running_balance_paisa ?? 0;
          const live = shown.filter((e) => e.state === 'posted');
          // Without the voided pairs the running balance is counted again, so no line includes a cancelled amount.
          let running = 0;
          const rows = showOld ? shown : live.map((e) => ({ ...e, running_balance_paisa: (running += balanceDelta(e)) }));
          const total = (...types: string[]) => live.reduce((s, e) => (types.includes(e.entry_type) ? s + e.amount_paisa : s), 0);
          return (
            <>
              <PageTitle action={
                <label className="text-sm">Balance up to <input type="date" className="field ml-2 w-44" value={upTo} onChange={(e) => e.target.value && setUpTo(e.target.value)} /></label>
              }>{account.name}</PageTitle>
              <SummaryBoxes items={[
                { label: balanceCaption(account.name, balance), value: formatPaisa(Math.abs(balance)), lead: true },
                { label: 'Sent', value: formatPaisa(total('sent')) },
                { label: 'Returned', value: formatPaisa(total('returned')) },
                { label: 'Borrowed, less repaid', value: formatPaisa(total('borrowed') - total('repaid')) },
              ]} />
              <EntryForm types={['sent', 'returned', 'borrowed', 'repaid']} counterpartyId={id} onSaved={load.reload} />
              <StatementBar name={account.name} ledger={ledger} />
              <ShowOld count={shown.filter((e) => e.state === 'voided').length} value={showOld} onChange={setShowOld} />
              <Table rows={rows} rowKey={(e) => e.id} rowClass={voidClass} empty="No entries up to this date."
                columns={[
                  { head: 'Date', cell: (e) => <span className="whitespace-nowrap">{formatDay(e.occurred_on)}</span> },
                  { head: 'Type', cell: typeLabel },
                  { head: 'Memo', cell: (e) => <span className="break-words">{e.notes}</span> },
                  { head: 'Bank / Cash', cell: (e) => <span className="whitespace-nowrap">{e.wallet_name ?? <span className="text-soft">–</span>}</span> },
                  { head: 'Given', number: true, cell: (e) => <Money paisa={side(e, 'sent', 'repaid')} /> },
                  { head: 'Received', number: true, cell: (e) => <Money paisa={side(e, 'returned', 'borrowed')} /> },
                  { head: 'Balance', number: true, cell: (e) => <Money paisa={e.running_balance_paisa} strong /> },
                  { head: 'Actions', number: true, cell: (e) => <EntryActions entry={e} onChanged={load.reload} /> },
                ]} />
            </>
          );
        }}
      </Ready>
    </>
  );
}

const side = (e: AccountRow, ...types: string[]) =>
  types.includes(e.entry_type) ? (e.reverses_id ? -e.amount_paisa : e.amount_paisa) : null;

const OUTCOME: Record<ShareOutcome, string> = {
  shared: '',
  cancelled: '',
  downloaded: 'PDF downloaded. WhatsApp mein chat khol kar yeh file attach karein.',
  printing: 'This statement has Urdu text. In the print window choose Save as PDF.',
};

function StatementBar({ name, ledger }: { name: string; ledger: AccountRow[] }) {
  const me = useMe();
  const [from, setFrom] = useState(() => monthRange(toDay(new Date())).from);
  const [to, setTo] = useState(() => toDay(new Date()));
  const [withVoided, setWithVoided] = useState(false);
  const [note, setNote] = useState('');

  async function run(make: typeof shareStatement) {
    if (from > to) return setNote('The first date must be before the second date.');
    const statement = buildStatement({
      name, entries: ledger, from, to, includeVoided: withVoided,
      receiptCounts: new Map(ledger.map((e) => [e.id, e.receipt_count])),
    });
    try {
      setNote(OUTCOME[await make(statement, me.name)]);
    } catch (e) {
      setNote(`Could not make the PDF: ${(e as Error).message}`);
    }
  }
  return (
    <section className="panel mb-6 p-4">
      <h2 className="font-semibold">Statement</h2>
      <p className="mb-3 text-sm text-soft">{HINTS.statement}</p>
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label>From<input type="date" className="field mt-1" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
        <label>To<input type="date" className="field mt-1" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} /></label>
        <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={withVoided} onChange={(e) => setWithVoided(e.target.checked)} />Show voided entries</label>
        <button className="btn" onClick={() => run(shareStatement)}>Share on WhatsApp</button>
        <button className="btn-quiet" onClick={() => run(downloadStatement)}>Download PDF</button>
      </div>
      {note && <p role="status" className="mt-3 text-sm">{note}</p>}
    </section>
  );
}
