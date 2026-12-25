import { balanceCaption, HINTS } from '@pocket-ledger/core';
import { router } from 'expo-router';
import { useState } from 'react';
import { amount } from '@/components/EntryTable';
import { SyncBar } from '@/components/SyncBar';
import { Button, Field, Heading, Hint, Page, Problem, Table } from '@/components/ui';
import { useLedger, useLocal } from '@/lib/ledger';

export default function Accounts() {
  const { store, changed } = useLedger();
  const accounts = useLocal('accounts', (db) => db.accounts());
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function add() {
    try {
      await store.addCounterparty({ name, phone });
      setName('');
      setPhone('');
      setError(null);
      changed();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Page>
      <SyncBar />
      <Hint>{HINTS.accounts}</Hint>
      {accounts && (
        <Table rows={accounts} rowKey={(a) => a.id} empty="No accounts yet. Pehla account neeche banayein."
          onPress={(a) => router.push({ pathname: '/account/[id]', params: { id: a.id } })}
          columns={[
            { head: 'Account', width: 120, strong: true, cell: (a) => a.name },
            { head: 'Status', width: 130, cell: (a) => balanceCaption(a.name, a.balance_paisa) },
            { head: 'Balance', width: 100, number: true, strong: true, cell: (a) => amount(a.balance_paisa) },
          ]} />
      )}
      <Heading>New account</Heading>
      <Field label="Name" value={name} onChangeText={setName} maxLength={80} placeholder="Huzaifa" />
      <Field label="Phone (optional)" value={phone} onChangeText={setPhone} maxLength={20} keyboardType="phone-pad" />
      {error && <Problem>{error}</Problem>}
      <Button label="Add account" onPress={() => void add()} />
    </Page>
  );
}
