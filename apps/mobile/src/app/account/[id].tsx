import { balanceCaption, formatPaisa, toDay } from '@pocket-ledger/core';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { AccountTable } from '@/components/EntryTable';
import { SyncBar } from '@/components/SyncBar';
import { Boxes, Button, DayField, Page } from '@/components/ui';
import { useLocal } from '@/lib/ledger';

export default function Account() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [upTo, setUpTo] = useState(toDay(new Date()));
  const account = useLocal(id, async (store) => (await store.accounts()).find((a) => a.id === id) ?? null);
  const rows = useLocal(`${id} ${upTo}`, (store) => store.accountLedger(id, upTo));
  if (!account || !rows) return <Page>{null}</Page>;

  const balance = rows.at(-1)?.running_balance_paisa ?? 0;
  const total = (type: string) => rows.reduce((sum, e) => (e.state === 'posted' && e.entry_type === type ? sum + e.amount_paisa : sum), 0);
  return (
    <Page>
      <Stack.Screen options={{ title: account.name }} />
      <SyncBar />
      <Boxes items={[
        { label: balanceCaption(account.name, balance), value: formatPaisa(Math.abs(balance)), tone: balance > 0 ? 'in' : balance < 0 ? 'out' : undefined },
        { label: 'Sent', value: formatPaisa(total('sent')) },
        { label: 'Returned', value: formatPaisa(total('returned')) },
        { label: 'Borrowed, less repaid', value: formatPaisa(total('borrowed') - total('repaid')) },
      ]} />
      <Button label="Add entry" onPress={() => router.push({ pathname: '/add', params: { mode: 'account', accountId: id } })} />
      <Button kind="quiet" label="PDF statement" onPress={() => router.push({ pathname: '/statement/[id]', params: { id } })} />
      <DayField label="Balance up to" value={upTo} onChange={setUpTo} />
      <AccountTable rows={rows} empty="Is tareekh tak koi entry nahi." />
    </Page>
  );
}
