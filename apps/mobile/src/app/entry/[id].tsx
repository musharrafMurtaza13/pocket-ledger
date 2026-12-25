import { formatDay, formatPaisa, HINTS } from '@pocket-ledger/core';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Image, Text, View } from 'react-native';
import { typeName } from '@/components/EntryTable';
import { Button, Field, Heading, Hint, Page, Problem, s, Title } from '@/components/ui';
import { useLedger, useLocal } from '@/lib/ledger';
import { getSlip, localSlip } from '@/lib/receipts';

/** Memo and slips can be added. The amount and date cannot be changed, only voided. */
export default function Entry() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { store, changed } = useLedger();
  const data = useLocal(id, async (db) => ({ entry: await db.entry(id), receipts: await db.receipts(id) }));
  const [notes, setNotes] = useState<string | null>(null); // null until the user types
  const [slips, setSlips] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const receipts = data?.receipts;
  useEffect(() => {
    if (!receipts) return;
    let current = true;
    void Promise.allSettled(receipts.map(localSlip)).then((results) => {
      if (!current) return;
      setSlips(results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])));
      if (results.some((r) => r.status === 'rejected')) setError('Kuch slips internet aane par nazar aayengi.');
    });
    return () => {
      current = false;
    };
  }, [receipts]);

  const entry = data?.entry;
  if (!entry) return <Page>{null}</Page>;

  const attempt = (work: () => Promise<unknown>) => void work().then(() => { setError(null); changed(); }, (e: Error) => setError(e.message));
  const addSlip = (source: 'camera' | 'gallery') =>
    attempt(async () => {
      const slip = await getSlip(source);
      if (slip) await store.attachReceipt(id, slip);
    });
  const confirmVoid = () =>
    Alert.alert('Void this entry?', HINTS.void, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Void', style: 'destructive', onPress: () => attempt(() => store.voidEntry(id, null)) },
    ]);

  return (
    <Page>
      <Title>{formatPaisa(entry.reverses_id ? -entry.amount_paisa : entry.amount_paisa)}</Title>
      <Text style={s.label}>{typeName(entry)}, {entry.counterparty_name ?? entry.category_name ?? 'Cash'}, {formatDay(entry.occurred_on)}</Text>
      {entry.state === 'voided' && <Problem>Yeh entry void ho chuki hai.</Problem>}
      {!!entry.is_pending && <Hint>Waiting to sync</Hint>}

      <Field label="Memo" value={notes ?? entry.notes ?? ''} onChangeText={setNotes} maxLength={1000} multiline />
      <Button kind="quiet" label="Save memo" disabled={notes === null || notes === (entry.notes ?? '')}
        onPress={() => attempt(async () => { await store.updateNotes(id, notes); setNotes(null); })} />

      {entry.state !== 'void_entry' && (
        <>
          <Heading>Slips</Heading>
          {slips.map((uri) => <Image key={uri} source={{ uri }} accessibilityLabel="Slip" style={{ height: 260, borderRadius: 6 }} resizeMode="contain" />)}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button kind="quiet" label="Camera" onPress={() => addSlip('camera')} />
            <Button kind="quiet" label="Gallery" onPress={() => addSlip('gallery')} />
          </View>
        </>
      )}
      {error && <Problem>{error}</Problem>}
      {entry.state === 'posted' && <Button kind="danger" label="Void this entry" onPress={confirmVoid} />}
    </Page>
  );
}
