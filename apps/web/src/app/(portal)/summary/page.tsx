'use client';
import { formatMonth, HINTS } from '@pocket-ledger/core';
import { useState } from 'react';
import { Money, PageTitle, Ready, Table, Toggle } from '@/components/ui';
import { accountPeriods, expensePeriods } from '@/lib/data';
import { useLoad } from '@/lib/useLoad';

export default function Summary() {
  const [period, setPeriod] = useState<'month' | 'year'>('month');
  const load = useLoad(period, () => Promise.all([accountPeriods(period), expensePeriods(period)]));
  const when = (r: { month?: string; year?: number }) => <span className="whitespace-nowrap">{r.month ? formatMonth(r.month) : r.year}</span>;
  return (
    <>
      <PageTitle hint={HINTS.summary} action={<Toggle label="Period" value={period} onChange={setPeriod} options={[['month', 'Monthly'], ['year', 'Yearly']]} />}>
        Monthly and yearly
      </PageTitle>
      <Ready load={load}>
        {([accounts, expenses]) => (
          <div className="grid gap-8">
            <section className="min-w-0">
              <h2 className="mb-2 font-semibold">Accounts</h2>
              <Table rows={accounts} rowKey={(r) => `${r.month ?? r.year} ${r.counterparty_id}`} empty="No account entries yet."
                columns={[
                  { head: period === 'month' ? 'Month' : 'Year', cell: when },
                  { head: 'Account', cell: (r) => r.name },
                  { head: 'Sent', number: true, cell: (r) => <Money paisa={r.sent_paisa} /> },
                  { head: 'Returned', number: true, cell: (r) => <Money paisa={r.returned_paisa} /> },
                  { head: 'Borrowed', number: true, cell: (r) => <Money paisa={r.borrowed_paisa} /> },
                  { head: 'Repaid', number: true, cell: (r) => <Money paisa={r.repaid_paisa} /> },
                  { head: 'Net change', number: true, cell: (r) => <Money paisa={r.net_paisa} strong /> },
                  { head: 'Balance at end', number: true, cell: (r) => <Money paisa={r.closing_balance_paisa} strong /> },
                ]} />
            </section>
            <section className="min-w-0">
              <h2 className="mb-2 font-semibold">Personal expenses</h2>
              <Table rows={expenses.filter((r) => r.spent_paisa !== 0)} rowKey={(r) => `${r.month ?? r.year} ${r.category_id}`} empty="No expenses yet."
                columns={[
                  { head: period === 'month' ? 'Month' : 'Year', cell: when },
                  { head: 'Category', cell: (r) => r.name },
                  { head: 'Spent', number: true, cell: (r) => <Money paisa={r.spent_paisa} strong /> },
                ]} />
            </section>
          </div>
        )}
      </Ready>
    </>
  );
}
