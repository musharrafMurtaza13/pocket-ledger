'use client';
import { formatDay, formatPaisa, HINTS, toDay } from '@pocket-ledger/core';
import Link from 'next/link';
import { useState } from 'react';
import { EntryForm } from '@/components/EntryForm';
import { EntryActions, typeLabel } from '@/components/EntryActions';
import { Money, Name, PageTitle, Ready, SummaryBoxes, Table } from '@/components/ui';
import { balances, dashboard, recentEntries } from '@/lib/data';
import { useLoad } from '@/lib/useLoad';

export default function Dashboard() {
  const [adding, setAdding] = useState(false);
  const load = useLoad('dashboard', () => Promise.all([dashboard(toDay(new Date())), recentEntries(10), balances()]));
  return (
    <>
      <PageTitle hint={HINTS.dashboard} action={<button className="btn" aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'Add money in'}</button>}>
        Dashboard
      </PageTitle>
      {adding && <EntryForm types={['cash_in']} onSaved={load.reload} />}
      <Ready load={load}>
        {([boxes, recent, accounts]) => (
          <>
            <SummaryBoxes items={[
              { label: 'Cash in hand', value: formatPaisa(boxes.cash_in_hand_paisa), lead: true },
              { label: 'Spent this month', value: formatPaisa(boxes.spent_this_month_paisa) },
              { label: 'Receivable (lena hai)', value: formatPaisa(boxes.receivable_paisa), tone: 'in' },
              { label: 'Payable (dena hai)', value: formatPaisa(boxes.payable_paisa), tone: 'out' },
            ]} />
            <div className="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
              <section className="min-w-0">
                <h2 className="mb-2 font-semibold">Latest entries</h2>
                <Table rows={recent} rowKey={(e) => e.id} empty="No entries yet. Pehle Add money in se apna mojooda cash likhein."
                  columns={[
                    { head: 'Date', cell: (e) => <span className="whitespace-nowrap">{formatDay(e.occurred_on)}</span> },
                    { head: 'Type', cell: typeLabel },
                    { head: 'For', cell: (e) => e.counterparty_name ?? e.category_name ?? 'Cash' },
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
        )}
      </Ready>
    </>
  );
}
