import type { OutboxOp } from '@pocket-ledger/core';
import { useEffect, useState } from 'react';
import { Alert, Switch, Text, View } from 'react-native';
import { useTheme, type ThemeChoice } from '@/components/theme';
import { Button, Choices, Glass, Heading, Hint, Page, Problem, Top } from '@/components/ui';
import { useLedger, useLocal, useSignOut, type SyncState } from '@/lib/ledger';
import { lockEnabled, setLock } from '@/lib/lock';

const KIND: Record<string, string> = {
  'counterparty.insert': 'Naya account', 'counterparty.update': 'Account ki tabdeeli', 'entry.insert': 'Entry',
  'entry.notes': 'Memo', 'receipt.upload': 'Slip photo',
};
const STATE: Partial<Record<SyncState, string>> = {
  syncing: 'Sync ho raha hai.', offline: 'Internet nahi hai ya bohat slow hai.', 'sign-in-needed': 'Dobara sign in karna hoga.',
  'database-behind': 'Supabase mein wallets wali SQL file abhi nahi chali.',
};

export default function Settings() {
  const { user, store, syncNow, syncState, changed } = useLedger();
  const signOut = useSignOut();
  const { c, s, choice, choose } = useTheme();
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
  async function leave() {
    const { pending, blocked: stuck } = await store.outboxCounts();
    if (!pending && !stuck) return signOut();
    Alert.alert('Kuch cheezein sync nahi hui', `${pending + stuck} cheez abhi sirf is phone par hain. Isi account se dobara sign in karne par sync ho jayengi.`, [
      { text: 'Rehne dein', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);
  }
  const giveUp = (op: OutboxOp) =>
    Alert.alert('Phone se hata dein?', op.kind === 'entry.insert' ? 'Yeh entry server par nahi gayi. Hatane se phone se bhi khatam ho jayegi.' : 'Yeh cheez server par nahi jayegi.', [
      { text: 'Rehne dein', style: 'cancel' },
      { text: 'Hata dein', style: 'destructive', onPress: () => void store.discardOp(op).then(changed) },
    ]);

  const waiting = counts?.pending ?? 0;
  return (
    <Page>
      <Top back title="Settings" />
      <Glass style={{ gap: 2 }}>
        <Text style={s.heading}>{user.name}</Text>
        <Hint>{user.email}</Hint>
      </Glass>

      <Heading>Sync</Heading>
      <Glass style={{ gap: 12 }}>
        <Text style={s.text}>{waiting || blocked?.length ? `${waiting} pending, ${blocked?.length ?? 0} ruki hui.` : 'Sab kuch server par mehfooz hai.'}</Text>
        {STATE[syncState] && <Hint>{STATE[syncState]}</Hint>}
        {blocked?.map((op) => (
          <View key={op.seq} style={{ gap: 8 }}>
            <Problem>{`${KIND[op.kind]}: ${op.last_error ?? ''}`}</Problem>
            {op.kind !== 'counterparty.insert' && <Button kind="quiet" icon="trash-outline" label="Phone se hata dein" onPress={() => giveUp(op)} />}
          </View>
        ))}
        <Button kind="quiet" icon="sync" label="Sync now" onPress={syncNow} disabled={syncState === 'syncing'} />
      </Glass>

      <Heading>Theme</Heading>
      <Choices<ThemeChoice> value={choice} onChange={choose} options={[['system', 'Phone jaisa'], ['light', 'Light'], ['dark', 'Dark']]} />

      <Heading>App lock</Heading>
      <Glass style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text style={[s.hint, { flex: 1 }]}>App kholne par fingerprint ya phone ka PIN mangein.</Text>
        <Switch accessibilityLabel="App lock" value={lock} onValueChange={(on) => void toggleLock(on)} trackColor={{ true: c.brand, false: c.rule }} thumbColor="#FFFFFF" />
      </Glass>
      {note && <Problem>{note}</Problem>}
      <Button kind="quiet" icon="log-out-outline" label="Sign out" onPress={() => void leave()} />
    </Page>
  );
}
