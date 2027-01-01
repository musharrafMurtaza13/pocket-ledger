import { formatPaisa, monthRange, toDay } from '@pocket-ledger/core';
import { router } from 'expo-router';
import { useState } from 'react';
import { EntryScreen } from '@/components/EntryList';
import { MonthPicker } from '@/components/MonthPicker';
import { SyncBar } from '@/components/SyncBar';
import { Boxes, Button, Top } from '@/components/ui';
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
    <EntryScreen tab rows={live} place="all" empty={rows ? 'Is mahine koi kharcha nahi likha.' : ''} header={
      <>
        <Top title="Kharcha" />
        <SyncBar />
        <Button icon="add" label="Add expense" onPress={() => router.push({ pathname: '/add', params: { mode: 'expense' } })} />
        <MonthPicker month={month} max={thisMonth} onChange={setMonth} />
        {rows && (
          <Boxes items={[
            { label: 'Total', value: formatPaisa(live.reduce((sum, e) => sum + e.amount_paisa, 0)) },
            ...[...totals].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([label, paisa]) => ({ label, value: formatPaisa(paisa) })),
          ]} />
        )}
      </>
    } />
  );
}
