import { formatDay, formatPaisa, HINTS } from '@pocket-ledger/core';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { entryFor, SyncChip, typeName } from '@/components/EntryList';
import { SlipButtons } from '@/components/SlipPicker';
import { useTheme } from '@/components/theme';
import { Button, Chip, Field, Glass, Heading, Hint, Page, Problem, Rise, Top } from '@/components/ui';
import { useLedger, useLocal } from '@/lib/ledger';
import { localSlip } from '@/lib/receipts';

export default function Entry() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { store, changed } = useLedger();
  const { c, s } = useTheme();
  const data = useLocal(id, async (db) => ({ entry: await db.entry(id), receipts: await db.receipts(id) }));
  const [notes, setNotes] = useState<string | null>(null); // null until the user types
  const [slips, setSlips] = useState<Record<string, string | null>>({}); // null: not on this phone and no internet
  const [error, setError] = useState<string | null>(null);

  // Each photo shows as soon as it is ready. A slow one does not hold up the rest.
  const receipts = data?.receipts;
  useEffect(() => {
    let current = true;
    for (const r of receipts ?? []) {
      const show = (uri: string | null) => current && setSlips((all) => ({ ...all, [r.id]: uri }));
      void localSlip(r).then(show, () => show(null));
    }
    return () => {
      current = false;
    };
  }, [receipts]);

  const entry = data?.entry;
  if (!entry) return <Page><Top back title="Entry" />{data && <Problem>Yeh entry ab nahi hai.</Problem>}</Page>;

  const attempt = (work: () => Promise<unknown>) => void work().then(() => { setError(null); changed(); }, (e: Error) => setError(e.message));
  const confirmVoid = () =>
    Alert.alert('Void this entry?', HINTS.void, [
      { text: 'Rehne dein', style: 'cancel' },
      { text: 'Void', style: 'destructive', onPress: () => attempt(() => store.voidEntry(id, null)) },
    ]);
  const facts = [
    ['Kis ka', entryFor(entry)], ['Type', typeName(entry)], ['Date', formatDay(entry.occurred_on)],
    ...(entry.entry_type !== 'transfer' && entry.wallet_name ? [['Account', entry.wallet_name]] : []),
  ] as [string, string][];

  return (
    <Page>
      <Top back title="Entry" />
      <Rise>
        <Glass style={{ gap: 14 }}>
          <Text style={[s.money, { fontSize: 32, fontWeight: '700', color: entry.state === 'posted' ? c.ink : c.soft }]}>{formatPaisa(entry.reverses_id ? -entry.amount_paisa : entry.amount_paisa)}</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <SyncChip entry={entry} />
            {!entry.is_pending && <Chip text="Server par mehfooz" tone="in" icon="checkmark" />}
            {entry.state !== 'posted' && <Chip text="Void" tone="soft" />}
          </View>
          {facts.map(([label, value]) => (
            <View key={label} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 16 }}>
              <Text style={s.hint}>{label}</Text>
              <Text style={[s.text, { flexShrink: 1, textAlign: 'right', fontWeight: '600' }]}>{value}</Text>
            </View>
          ))}
        </Glass>
      </Rise>
      {!!entry.is_pending && !entry.is_blocked && <Hint>Yeh phone par mehfooz hai. Internet theek hote hi server par chali jayegi.</Hint>}
      {!!entry.is_blocked && <Problem>Server ne yeh entry nahi li. Wajah Settings mein likhi hai.</Problem>}

      {entry.state === 'posted' && (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button grow icon="create-outline" label="Edit" onPress={() => router.push({ pathname: '/edit/[id]', params: { id } })} />
          <Button grow kind="danger" icon="close-circle-outline" label="Void" onPress={confirmVoid} />
        </View>
      )}

      <Field label="Memo" value={notes ?? entry.notes ?? ''} onChangeText={setNotes} maxLength={1000} multiline />
      {notes !== null && notes !== (entry.notes ?? '') && (
        <Button kind="quiet" label="Save memo" onPress={() => attempt(async () => { await store.updateNotes(id, notes); setNotes(null); })} />
      )}

      {entry.state !== 'void_entry' && (
        <>
          <Heading>Slips</Heading>
          {receipts?.map((r) => slips[r.id]
            ? <Image key={r.id} source={{ uri: slips[r.id]! }} accessibilityLabel="Slip" style={{ height: 280, borderRadius: 16 }} contentFit="contain" />
            : <Hint key={r.id}>{slips[r.id] === null ? 'Yeh slip is phone par nahi hai. Internet aane par nazar aayegi.' : 'Slip khul rahi hai…'}</Hint>)}
          {entry.state === 'posted' && <SlipButtons onSlip={(slip) => attempt(() => store.attachReceipt(id, slip))} onError={setError} />}
        </>
      )}
      {error && <Problem>{error}</Problem>}
    </Page>
  );
}
