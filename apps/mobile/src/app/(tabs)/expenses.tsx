import { formatPaisa, HINTS, monthRange, toDay } from '@pocket-ledger/core';
import { router } from 'expo-router';
import { useState } from 'react';
import { EntryTable } from '@/components/EntryTable';
import { MonthPicker } from '@/components/MonthPicker';
import { SyncBar } from '@/components/SyncBar';
import { Boxes, Button, Hint, Page } from '@/components/ui';
import { useLocal } from '@/lib/ledger';

export default function Expenses() {
  const thisMonth = toDay(new Date()).slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const rows = useLocal(month, (store) => {
    const { from, to } = monthRange(month);
    return store.entriesBetween(['expense'], from, to);
  });
  const live = rows?.filter((e) => e.state === 'posted') ?? [];
  const totals = new Map<string, number>();
  for (const e of live) totals.set(e.category_name ?? '', (totals.get(e.category_name ?? '') ?? 0) + e.amount_paisa);
  return (
    <Page>
      <SyncBar />
      <Hint>{HINTS.expenses}</Hint>
      <Button label="Add expense" onPress={() => router.push({ pathname: '/add', params: { mode: 'expense' } })} />
      <MonthPicker month={month} max={thisMonth} onChange={setMonth} />
      {rows && (
        <>
          <Boxes items={[
            { label: 'Total', value: formatPaisa(live.reduce((sum, e) => sum + e.amount_paisa, 0)) },
            ...[...totals].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([label, paisa]) => ({ label, value: formatPaisa(paisa) })),
          ]} />
          <EntryTable view="expenses" rows={rows} empty="Is mahine koi kharcha nahi likha." />
        </>
      )}
    </Page>
  );
}
