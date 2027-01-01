import { balanceCaption, formatPaisa, toDay } from '@pocket-ledger/core';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { EntryScreen } from '@/components/EntryList';
import { SyncBar } from '@/components/SyncBar';
import { Boxes, Button, DayField, Page, Top } from '@/components/ui';
import { useLocal } from '@/lib/ledger';

export default function Account() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [upTo, setUpTo] = useState(toDay(new Date()));
  const [showOld, setShowOld] = useState(false);
  const account = useLocal(id, async (store) => (await store.accounts()).find((a) => a.id === id) ?? null);
  const all = useLocal(`${id} ${upTo}`, (store) => store.accountLedger(id, upTo));
  // Newest first on a phone. Without the voided pairs the balance is counted again, so no line includes a cancelled amount.
  const rows = useMemo(() => {
    if (!all || showOld) return [...(all ?? [])].reverse();
    let running = 0;
    return all.filter((e) => e.state === 'posted').map((e) => ({ ...e, running_balance_paisa: (running += e.entry_type === 'sent' || e.entry_type === 'repaid' ? e.amount_paisa : -e.amount_paisa) })).reverse();
  }, [all, showOld]);
  if (!account || !all) return <Page><Top back title="" /></Page>;

  const balance = all.at(-1)?.running_balance_paisa ?? 0;
  const total = (type: string) => all.reduce((sum, e) => (e.state === 'posted' && e.entry_type === type ? sum + e.amount_paisa : sum), 0);
  const old = all.some((e) => e.state === 'voided');
  return (
    <EntryScreen rows={rows} place="account" empty="Is tareekh tak koi entry nahi." header={
      <>
        <Top back title={account.name} />
        <SyncBar />
        <Boxes items={[
          { label: balanceCaption(account.name, balance), value: formatPaisa(Math.abs(balance)), tone: balance > 0 ? 'in' : balance < 0 ? 'out' : undefined },
          { label: 'Sent', value: formatPaisa(total('sent')) },
          { label: 'Returned', value: formatPaisa(total('returned')) },
          { label: 'Borrowed, less repaid', value: formatPaisa(total('borrowed') - total('repaid')) },
        ]} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button grow icon="add" label="Add entry" onPress={() => router.push({ pathname: '/add', params: { mode: 'account', accountId: id } })} />
          <Button grow kind="quiet" icon="document-text-outline" label="PDF" onPress={() => router.push({ pathname: '/statement/[id]', params: { id } })} />
        </View>
        <DayField label="Balance up to" value={upTo} onChange={setUpTo} />
        {old && <Button kind="quiet" label={showOld ? 'Void entries chhupayein' : 'Void entries bhi dikhayein'} onPress={() => setShowOld(!showOld)} />}
      </>
    } />
  );
}
