import { formatPaisa, HINTS, toDay } from '@pocket-ledger/core';
import { router } from 'expo-router';
import { View } from 'react-native';
import { EntryTable } from '@/components/EntryTable';
import { SyncBar } from '@/components/SyncBar';
import { Boxes, Button, Heading, Hint, Page } from '@/components/ui';
import { useLocal } from '@/lib/ledger';

export default function Dashboard() {
  const boxes = useLocal('dashboard', (store) => store.dashboard(toDay(new Date())));
  const recent = useLocal('recent', (store) => store.recentEntries(10));
  return (
    <Page>
      <SyncBar />
      <Hint>{HINTS.dashboard}</Hint>
      {boxes && (
        <Boxes items={[
          { label: 'Cash in hand', value: formatPaisa(boxes.cash) },
          { label: 'Spent this month', value: formatPaisa(boxes.spent) },
          { label: 'Receivable (lena hai)', value: formatPaisa(boxes.receivable), tone: 'in' },
          { label: 'Payable (dena hai)', value: formatPaisa(boxes.payable), tone: 'out' },
        ]} />
      )}
      <View style={{ gap: 10 }}>
        <Button label="Add expense" onPress={() => router.push({ pathname: '/add', params: { mode: 'expense' } })} />
        <Button kind="quiet" label="Add money in" onPress={() => router.push({ pathname: '/add', params: { mode: 'cash' } })} />
      </View>
      <Heading>Latest entries</Heading>
      {recent && <EntryTable view="recent" rows={recent} empty="No entries yet. Pehle Add money in se apna mojooda cash likhein." />}
    </Page>
  );
}
