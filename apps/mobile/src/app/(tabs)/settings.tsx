import { useEffect, useState } from 'react';
import { Alert, Switch, Text, View } from 'react-native';
import { color } from '@/components/theme';
import { Button, Heading, Hint, Page, Problem, s, Table } from '@/components/ui';
import { useLedger, useLocal } from '@/lib/ledger';
import { lockEnabled, setLock } from '@/lib/lock';
import { supabase } from '@/lib/supabase';

const KIND: Record<string, string> = {
  'counterparty.insert': 'New account', 'counterparty.update': 'Account change', 'entry.insert': 'Entry',
  'entry.notes': 'Memo', 'receipt.upload': 'Slip photo',
};

export default function Settings() {
  const { user, store, syncNow, syncState } = useLedger();
  const counts = useLocal('counts', (db) => db.outboxCounts());
  const blocked = useLocal('blocked', (db) => db.blockedOps());
  const [lock, setLockState] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => void lockEnabled().then(setLockState), []);

  async function toggleLock(on: boolean) {
    if (await setLock(on)) {
      setLockState(on);
      setNote(null);
    } else setNote('Pehle phone ki settings mein fingerprint ya face lock set karein.');
  }
  async function signOut() {
    const { pending, blocked: stuck } = await store.outboxCounts();
    const leave = () => void supabase.auth.signOut({ scope: 'local' });
    if (!pending && !stuck) return leave();
    Alert.alert('Kuch entries sync nahi hui', `${pending + stuck} item abhi sirf is phone par hain. Isi account se dobara sign in karne par sync ho jayengi.`, [
      { text: 'Stay', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: leave },
    ]);
  }
  return (
    <Page>
      <Text style={s.label}>{user.name}</Text>
      <Hint>{user.email}</Hint>

      <Heading>Sync</Heading>
      <Hint>{syncState === 'syncing' ? 'Sync ho raha hai.' : counts && counts.pending + counts.blocked > 0 ? `${counts.pending} waiting, ${counts.blocked} with a problem.` : 'Sab kuch server par mehfooz hai.'}</Hint>
      {!!blocked?.length && (
        <Table rows={blocked} rowKey={(o) => String(o.seq)} empty=""
          columns={[{ head: 'Item', width: 100, cell: (o) => KIND[o.kind]! }, { head: 'Problem', width: 220, cell: (o) => o.last_error ?? '' }]} />
      )}
      <Button kind="quiet" label="Sync now" onPress={syncNow} disabled={syncState === 'syncing'} />

      <Heading>App lock</Heading>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <Text style={[s.hint, { flex: 1 }]}>App kholne par fingerprint ya phone ka PIN mangein.</Text>
        <Switch accessibilityLabel="App lock" value={lock} onValueChange={(on) => void toggleLock(on)} trackColor={{ true: color.brand, false: color.rule }} />
      </View>
      {note && <Problem>{note}</Problem>}
      <Button kind="quiet" label="Sign out" onPress={() => void signOut()} />
    </Page>
  );
}
