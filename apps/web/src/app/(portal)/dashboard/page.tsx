'use client';
import { formatDay, formatPaisa, HINTS, toDay } from '@pocket-ledger/core';
import Link from 'next/link';
import { useState } from 'react';
import { EntryForm } from '@/components/EntryForm';
import { EntryActions, entryFor, typeLabel } from '@/components/EntryActions';
import { Money, Name, PageTitle, Ready, SummaryBoxes, Table } from '@/components/ui';
import { WalletCards } from '@/components/WalletCards';
import { balances, dashboard, recentEntries, wallets } from '@/lib/data';
import { useLoad } from '@/lib/useLoad';

export default function Dashboard() {
  const [adding, setAdding] = useState(false);
  const load = useLoad('dashboard', () => Promise.all([dashboard(toDay(new Date())), recentEntries(10), balances(), wallets()]));
  return (
    <>
      <PageTitle hint={HINTS.dashboard} action={<button className="btn" aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'Add money in'}</button>}>
        Dashboard
      </PageTitle>
      {adding && <EntryForm types={['cash_in']} onSaved={load.reload} />}
      <Ready load={load}>
        {([boxes, recent, accounts, all]) => {
          const banks = all.filter((w) => !w.is_archived);
          return (
            <>
              <SummaryBoxes items={[
                banks.length
                  ? { label: 'Bank aur cash mila kar', value: formatPaisa(banks.reduce((s, w) => s + w.balance_paisa, 0)), lead: true }
                  : { label: 'Cash in hand', value: formatPaisa(boxes.cash_in_hand_paisa), lead: true },
                { label: 'Spent this month', value: formatPaisa(boxes.spent_this_month_paisa) },
                { label: 'Receivable (lena hai)', value: formatPaisa(boxes.receivable_paisa), tone: 'in' },
                { label: 'Payable (dena hai)', value: formatPaisa(boxes.payable_paisa), tone: 'out' },
              ]} />
              {banks.length
                ? <WalletCards wallets={banks} />
                : <p className="panel mb-6 p-4 text-sm">Apne bank aur cash ka balance bhi yahan dekhein. <Link className="font-semibold text-brand underline-offset-2 hover:underline" href="/banks/">Meezan, Bank AL Habib aur Cash add karein</Link></p>}
              <div className="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
                <section className="min-w-0">
                  <h2 className="mb-2 font-semibold">Latest entries</h2>
                  <Table rows={recent} rowKey={(e) => e.id} empty="No entries yet."
                    columns={[
                      { head: 'Date', cell: (e) => <span className="whitespace-nowrap">{formatDay(e.occurred_on)}</span> },
                      { head: 'Type', cell: typeLabel },
                      { head: 'For', cell: (e) => <>{entryFor(e) || '–'}{e.wallet_name && e.entry_type !== 'transfer' && <span className="block text-xs text-soft">{e.wallet_name}</span>}</> },
                      { head: 'Amount', number: true, cell: (e) => <Money paisa={e.amount_paisa} /> },
                      { head: 'Actions', number: true, cell: (e) => <EntryActions entry={e} onChanged={load.reload} /> },
                    ]} />
                </section>
                <section className="min-w-0">
                  <h2 className="mb-2 font-semibold">Open balances</h2>
                  <Table rows={accounts.filter((a) => a.balance_paisa !== 0)} rowKey={(a) => a.counterparty_id} empty="Nobody owes anything."
                    columns={[
                      { head: 'Account', cell: (a) => <Link className="text-brand underline-offset-2 hover:underline" href={`/account/?id=${a.counterparty_id}`}><Name>{a.name}</Name></Link> },
                      { head: 'Balance', number: true, cell: (a) => <span className={a.balance_paisa > 0 ? 'text-in' : 'text-out'}><Money paisa={a.balance_paisa} strong /></span> },
                    ]} />
                </section>
              </div>
            </>
          );
        }}
      </Ready>
    </>
  );
}
