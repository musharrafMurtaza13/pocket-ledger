import { ENTRY_LABELS, HINTS, parseRupees, toDay, type EntryType } from '@pocket-ledger/core';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Image, View } from 'react-native';
import { Button, Choices, DayField, Field, Heading, Hint, Page, Problem } from '@/components/ui';
import { useLedger, useLocal } from '@/lib/ledger';
import { getSlip, type PreparedSlip } from '@/lib/receipts';

const TYPES: Record<string, EntryType[]> = {
  expense: ['expense'], cash: ['cash_in'], account: ['sent', 'returned', 'borrowed', 'repaid'],
};

export default function AddEntry() {
  const { mode = 'expense', accountId } = useLocalSearchParams<{ mode?: string; accountId?: string }>();
  const types = TYPES[mode] ?? TYPES.expense!;
  const { store, changed } = useLedger();
  const categories = useLocal('categories', (db) => db.categories());
  const [type, setType] = useState<EntryType>(types[0]!);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [day, setDay] = useState(toDay(new Date()));
  const [notes, setNotes] = useState('');
  const [slip, setSlip] = useState<PreparedSlip | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false); // a double tap must not save twice

  async function addSlip(source: 'camera' | 'gallery') {
    try {
      setSlip((await getSlip(source)) ?? slip);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function save() {
    if (saving.current) return;
    const amount = parseRupees(text);
    if (!amount) return setError('Raqam rupees mein likhein, misaal: 50,000');
    saving.current = true;
    try {
      const entry = await store.addEntry({
        entry_type: type, amount_paisa: amount, occurred_on: day, notes,
        counterparty_id: accountId ?? null, category_id: type === 'expense' ? categoryId : null,
      });
      if (slip) await store.attachReceipt(entry.id, slip);
      changed();
      router.back();
    } catch (e) {
      saving.current = false;
      setError((e as Error).message);
    }
  }
  const category = categories?.find((c) => c.id === categoryId);
  return (
    <Page>
      {types.length > 1 && <Choices value={type} onChange={setType} options={types.map((t) => [t, ENTRY_LABELS[t].label] as const)} />}
      <Hint>{ENTRY_LABELS[type].hint}</Hint>
      {type === 'expense' && (
        <>
          <Heading>Category</Heading>
          {categories?.length === 0 && <Problem>Categories abhi download nahi hui. Ek dafa internet on karein.</Problem>}
          <Choices value={categoryId} onChange={setCategoryId} options={(categories ?? []).map((c) => [c.id, c.name] as const)} />
          {category?.hint && <Hint>{category.hint}</Hint>}
        </>
      )}
      <Field label="Amount (Rs.)" value={text} onChangeText={setText} keyboardType="decimal-pad" placeholder="50,000" autoFocus={types.length === 1 && type !== 'expense'} />
      <DayField label="Date" value={day} onChange={setDay} />
      <Field label="Memo (optional)" value={notes} onChangeText={setNotes} maxLength={1000} multiline />
      <Hint>{HINTS.notes}</Hint>
      <Heading>Slip photo (optional)</Heading>
      <Hint>{HINTS.receipt}</Hint>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button kind="quiet" label="Camera" onPress={() => void addSlip('camera')} />
        <Button kind="quiet" label="Gallery" onPress={() => void addSlip('gallery')} />
      </View>
      {slip && <Image source={{ uri: slip.localUri }} accessibilityLabel="Slip" style={{ height: 180, borderRadius: 6 }} resizeMode="contain" />}
      {error && <Problem>{error}</Problem>}
      <Button label="Save entry" onPress={() => void save()} />
    </Page>
  );
}
