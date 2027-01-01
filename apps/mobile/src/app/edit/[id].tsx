import { ENTRY_LABELS, formatPaisa, HINTS, isMoneyIn, parseRupees, cleanNotes, type Category, type EntryType, type EntryView, type NewEntry, type WalletBalance } from '@pocket-ledger/core';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ToastAndroid } from 'react-native';
import { Button, Choices, DayField, Field, Glass, Hint, Page, Problem, Top } from '@/components/ui';
import { WalletChoice, walletsOn } from '@/components/WalletChoice';
import { useLedger, useLocal } from '@/lib/ledger';

const ACCOUNT_TYPES: EntryType[] = ['sent', 'returned', 'borrowed', 'repaid'];

export default function EditEntry() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useLocal(`edit ${id}`, async (db) => ({ entry: await db.entry(id), categories: await db.categories(), wallets: await db.wallets() }));
  if (data?.entry?.state !== 'posted') return <Page><Top back title="Edit" />{data && <Problem>Yeh entry ab badli nahi ja sakti. Shayad web par pehle badal chuki hai.</Problem>}</Page>;
  return <Form entry={data.entry} categories={data.categories} wallets={data.wallets} />;
}

/** Feels like an ordinary edit. Underneath, the old entry is voided and a corrected one added, in one step. */
function Form({ entry, categories, wallets }: { entry: EntryView; categories: Category[]; wallets: WalletBalance[] }) {
  const { store, changed } = useLedger();
  const [type, setType] = useState(entry.entry_type);
  const [text, setText] = useState(formatPaisa(entry.amount_paisa, { prefix: false }));
  const [day, setDay] = useState(entry.occurred_on);
  const [categoryId, setCategoryId] = useState(entry.category_id);
  const [walletId, setWalletId] = useState(entry.wallet_id ?? null);
  const [toWalletId, setToWalletId] = useState(entry.to_wallet_id ?? null);
  const [notes, setNotes] = useState(entry.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);

  const isTransfer = entry.entry_type === 'transfer';
  // A bank that was not being tracked yet on the chosen day cannot take the entry.
  const options = walletsOn(wallets, day, [entry.wallet_id, entry.to_wallet_id]);
  const listed = (wallet: string | null) => (options.some((w) => w.id === wallet) ? wallet : null);

  async function save() {
    if (saving.current) return;
    const amount = parseRupees(text);
    if (!amount) return setError('Raqam rupees mein likhein, misaal: 50,000');
    if (entry.wallet_id && options.length && !listed(walletId)) return setError('Account chunein.');
    if (isTransfer && (!listed(walletId) || !listed(toWalletId))) return setError('Dono account chunein.');
    if (isTransfer && walletId === toWalletId) return setError('Dono taraf alag account chunein.');
    const input: NewEntry = {
      entry_type: type, amount_paisa: amount, occurred_on: day, counterparty_id: entry.counterparty_id, category_id: categoryId,
      wallet_id: listed(walletId), to_wallet_id: isTransfer ? listed(toWalletId) : null, notes: cleanNotes(notes),
    };
    const onlyMemo = type === entry.entry_type && amount === entry.amount_paisa && day === entry.occurred_on && categoryId === entry.category_id &&
      input.wallet_id === (entry.wallet_id ?? null) && input.to_wallet_id === (entry.to_wallet_id ?? null);
    saving.current = true;
    try {
      let shown = entry.id;
      if (!onlyMemo) shown = (await store.editEntry(entry.id, input)).id;
      else if (input.notes !== entry.notes) await store.updateNotes(entry.id, input.notes ?? null);
      changed();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      ToastAndroid.show('Update ho gaya', ToastAndroid.SHORT);
      router.dismissTo({ pathname: '/entry/[id]', params: { id: shown } });
    } catch (e) {
      saving.current = false;
      setError((e as Error).message);
    }
  }
  return (
    <Page>
      <Top back title="Edit entry" />
      <Hint>{HINTS.edit}</Hint>
      {ACCOUNT_TYPES.includes(entry.entry_type) && <Choices value={type} onChange={setType} options={ACCOUNT_TYPES.map((t) => [t, ENTRY_LABELS[t].label] as const)} />}
      <Glass style={{ gap: 16 }}>
        <Field big money label="Amount (Rs.)" value={text} onChangeText={setText} keyboardType="decimal-pad" />
        {options.length > 0 && <WalletChoice label={isMoneyIn(type) ? 'Kis account mein aaye?' : 'Kis account se?'} value={listed(walletId)} onChange={setWalletId} options={options} />}
        {isTransfer && <WalletChoice label="Kis account mein?" value={listed(toWalletId)} onChange={setToWalletId} options={options} />}
        {entry.entry_type === 'expense' && <Choices label="Category" value={categoryId} onChange={setCategoryId} options={categories.map((k) => [k.id, k.name] as const)} />}
        <DayField label="Date" value={day} onChange={setDay} />
        <Field label="Memo (optional)" value={notes} onChangeText={setNotes} maxLength={1000} multiline />
      </Glass>
      {error && <Problem>{error}</Problem>}
      <Button icon="checkmark" label="Save changes" onPress={() => void save()} />
    </Page>
  );
}
