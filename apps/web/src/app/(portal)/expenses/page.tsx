'use client';
import { formatDay, formatMonth, formatPaisa, HINTS, monthRange, toDay } from '@pocket-ledger/core';
import { useState } from 'react';
import { EntryActions, voidClass } from '@/components/EntryActions';
import { EntryForm } from '@/components/EntryForm';
import { Money, PageTitle, Ready, ShowOld, SummaryBoxes, Table } from '@/components/ui';
import { categories, entriesBetween } from '@/lib/data';
import { useLoad } from '@/lib/useLoad';

export default function Expenses() {
  const [month, setMonth] = useState(toDay(new Date()).slice(0, 7));
  const [showOld, setShowOld] = useState(false);
  const cats = useLoad('categories', categories);
  const load = useLoad(`expenses ${month}`, () => {
    const { from, to } = monthRange(month);
    return entriesBetween(['expense'], from, to);
  });
  return (
    <>
      <PageTitle hint={HINTS.expenses} action={
        <label className="text-sm">Month <input type="month" className="field ml-2 w-44" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></label>
      }>Personal expenses</PageTitle>
      <Ready load={cats}>{(list) => <EntryForm types={['expense']} categories={list} onSaved={load.reload} />}</Ready>
      <Ready load={load}>
        {(entries) => {
          const live = entries.filter((e) => e.state === 'posted');
          const byCategory = new Map<string, number>();
          for (const e of live) byCategory.set(e.category_name ?? '', (byCategory.get(e.category_name ?? '') ?? 0) + e.amount_paisa);
          const top = [...byCategory].sort((a, b) => b[1] - a[1]).slice(0, 3);
          return (
            <>
              <SummaryBoxes items={[
                { label: `Spent in ${formatMonth(month)}`, value: formatPaisa(live.reduce((s, e) => s + e.amount_paisa, 0)), lead: true },
                ...top.map(([label, paisa]) => ({ label, value: formatPaisa(paisa) })),
              ]} />
              <ShowOld count={entries.filter((e) => e.state === 'voided').length} value={showOld} onChange={setShowOld} />
              <Table rows={showOld ? entries : live} rowKey={(e) => e.id} rowClass={voidClass} empty="No expenses in this month."
                columns={[
                  { head: 'Date', cell: (e) => <span className="whitespace-nowrap">{formatDay(e.occurred_on)}</span> },
                  { head: 'Category', cell: (e) => <>{e.category_name}{e.state === 'void_entry' && ' (void)'}</> },
                  { head: 'Memo', cell: (e) => <span className="break-words">{e.notes}</span> },
                  { head: 'Bank / Cash', cell: (e) => <span className="whitespace-nowrap">{e.wallet_name ?? <span className="text-soft">–</span>}</span> },
                  { head: 'Amount', number: true, cell: (e) => <Money paisa={e.reverses_id ? -e.amount_paisa : e.amount_paisa} /> },
                  { head: 'Actions', number: true, cell: (e) => <EntryActions entry={e} onChanged={load.reload} /> },
                ]} />
            </>
          );
        }}
      </Ready>
    </>
  );
}
