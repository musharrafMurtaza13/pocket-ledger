import { formatMonth, HINTS } from '@pocket-ledger/core';
import { useState } from 'react';
import { amount } from '@/components/EntryList';
import { Choices, Heading, Hint, Page, Table, Top } from '@/components/ui';
import { useLocal } from '@/lib/ledger';

export default function Summary() {
  const [period, setPeriod] = useState<'month' | 'year'>('month');
  const accounts = useLocal(period, (store) => store.accountSummary(period));
  const expenses = useLocal(period, (store) => store.expenseSummary(period));
  const when = (p: string) => (period === 'month' ? formatMonth(p) : p);
  const head = period === 'month' ? 'Month' : 'Year';
  return (
    <Page tab>
      <Top title="Summary" />
      <Hint>{HINTS.summary}</Hint>
      <Choices value={period} onChange={setPeriod} options={[['month', 'Monthly'], ['year', 'Yearly']]} />
      <Heading>Kharcha</Heading>
      {expenses && (
        <Table rows={expenses.filter((r) => r.spent_paisa !== 0)} rowKey={(r) => `${r.period} ${r.name}`} empty="Abhi koi kharcha nahi."
          columns={[
            { head, width: 80, cell: (r) => when(r.period) },
            { head: 'Category', width: 130, cell: (r) => r.name },
            { head: 'Spent', width: 100, number: true, strong: true, cell: (r) => amount(r.spent_paisa) },
          ]} />
      )}
      <Heading>Accounts</Heading>
      {accounts && (
        <Table rows={accounts} rowKey={(r) => `${r.period} ${r.name}`} empty="Abhi kisi account mein entry nahi."
          columns={[
            { head, width: 80, cell: (r) => when(r.period) },
            { head: 'Account', width: 100, cell: (r) => r.name },
            { head: 'Sent', width: 90, number: true, cell: (r) => amount(r.sent_paisa) },
            { head: 'Returned', width: 90, number: true, cell: (r) => amount(r.returned_paisa) },
            { head: 'Borrowed', width: 90, number: true, cell: (r) => amount(r.borrowed_paisa) },
            { head: 'Repaid', width: 90, number: true, cell: (r) => amount(r.repaid_paisa) },
            { head: 'Net change', width: 100, number: true, strong: true, cell: (r) => amount(r.net_paisa) },
          ]} />
      )}
    </Page>
  );
}
