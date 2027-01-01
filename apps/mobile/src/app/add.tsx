import { ENTRY_LABELS, formatDay, formatPaisa, isMoneyIn, parseRupees, toDay, type EntryType, type NewSlip } from '@pocket-ledger/core';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, ToastAndroid, View } from 'react-native';
import { SlipPicker } from '@/components/SlipPicker';
import { useTheme } from '@/components/theme';
import { Button, Choices, DayField, Field, Glass, Hint, Page, Problem, Rise, Top } from '@/components/ui';
import { WalletChoice, walletsOn } from '@/components/WalletChoice';
import { useLedger, useLocal } from '@/lib/ledger';

const TYPES: Record<string, { title: string; types: EntryType[] }> = {
  expense: { title: 'Naya kharcha', types: ['expense'] },
  cash: { title: 'Money in', types: ['cash_in'] },
  account: { title: 'Nayi entry', types: ['sent', 'returned', 'borrowed', 'repaid'] },
  transfer: { title: 'Transfer', types: ['transfer'] },
};

/** One bank's share of a payment. Nearly always there is just one. */
interface Part {
  key: number;
  amount: string;
  walletId: string | null;
  slip: NewSlip | null;
}
const emptyPart = (key = 0): Part => ({ key, amount: '', walletId: null, slip: null });

/** Saves to the phone and closes at once. Sending it to the server is the sync's job. */
export default function AddEntry() {
  const { mode = 'expense', accountId, from } = useLocalSearchParams<{ mode?: string; accountId?: string; from?: string }>();
  const { title, types } = TYPES[mode] ?? TYPES.expense!;
  const { store, changed } = useLedger();
  const { c, s } = useTheme();
  const data = useLocal('add', async (db) => ({ categories: await db.categories(), wallets: await db.wallets(), last: await db.lastWalletId() }));
  const [type, setType] = useState<EntryType>(types[0]!);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [day, setDay] = useState(toDay(new Date()));
  const [notes, setNotes] = useState('');
  const [parts, setParts] = useState<Part[]>([emptyPart()]);
  const [toWallet, setToWallet] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false); // a double tap must not save twice

  const isTransfer = type === 'transfer';
  const options = walletsOn(data?.wallets ?? [], day);
  const canSplit = !isTransfer && options.length > 1;
  const shown = canSplit ? parts : parts.slice(0, 1);
  const preferred = () => (options.find((w) => w.id === (from ?? data?.last)) ?? options[0])?.id ?? null;
  const walletOf = (p: Part, i: number) => (options.some((w) => w.id === p.walletId) ? p.walletId : i === 0 ? preferred() : null);
  const change = (key: number, next: Partial<Part>) => setParts((all) => all.map((p) => (p.key === key ? { ...p, ...next } : p)));
  const total = shown.reduce((sum, p) => sum + (parseRupees(p.amount) ?? 0), 0);
  const trackedFrom = (data?.wallets ?? []).filter((w) => !w.is_archived).map((w) => w.opening_on).sort()[0];

  async function save() {
    if (saving.current) return;
    const used = shown.map((p, i) => ({ amount: parseRupees(p.amount), walletId: walletOf(p, i), slip: p.slip }));
    if (used.some((p) => !p.amount)) return setError('Raqam rupees mein likhein, misaal: 50,000');
    if (type === 'expense' && !categoryId) return setError('Category chunein, misaal: Petrol.');
    if (options.length && used.some((p) => !p.walletId)) return setError('Har hissay ka account chunein.');
    if (new Set(used.map((p) => p.walletId)).size < used.length) return setError('Har hissay mein alag account chunein.');
    if (isTransfer && !options.some((w) => w.id === toWallet)) return setError('Kis account mein gaye? Woh chunein.');
    if (isTransfer && used[0]!.walletId === toWallet) return setError('Dono taraf alag account chunein.');
    saving.current = true;
    try {
      await store.addEntries(used.map((p) => ({
        slip: p.slip,
        input: {
          entry_type: type, amount_paisa: p.amount!, occurred_on: day, notes,
          counterparty_id: isTransfer ? null : (accountId ?? null), category_id: type === 'expense' ? categoryId : null,
          wallet_id: p.walletId, to_wallet_id: isTransfer ? toWallet : null,
        },
      })));
      changed();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      ToastAndroid.show('Save ho gaya', ToastAndroid.SHORT);
      router.back();
    } catch (e) {
      saving.current = false;
      setError((e as Error).message);
    }
  }

  const category = data?.categories.find((k) => k.id === categoryId);
  const from_ = isMoneyIn(type) ? 'Kis account mein aaye?' : 'Kis account se?';
  return (
    <Page>
      <Top back title={title} />
      {types.length > 1 && <Choices value={type} onChange={setType} options={types.map((t) => [t, ENTRY_LABELS[t].label] as const)} />}
      {type !== 'expense' && <Hint>{ENTRY_LABELS[type].hint}</Hint>}

      {shown.map((p, i) => (
        <Rise key={p.key}>
          <Glass style={{ gap: 16 }}>
            <Field big money label={shown.length > 1 ? `Hissa ${i + 1} (Rs.)` : 'Amount (Rs.)'} value={p.amount} onChangeText={(amount) => change(p.key, { amount })} keyboardType="decimal-pad" placeholder="50,000" autoFocus={i === 0 || p.key > 0} />
            {options.length > 0 && <WalletChoice label={from_} value={walletOf(p, i)} onChange={(walletId) => change(p.key, { walletId })} options={options} />}
            {isTransfer && <WalletChoice label="Kis account mein?" value={toWallet} onChange={setToWallet} options={options.filter((w) => w.id !== walletOf(p, 0))} />}
            {shown.length > 1 && <SlipPicker slip={p.slip} onSlip={(slip) => change(p.key, { slip })} onError={setError} />}
            {i > 0 && <Button kind="danger" icon="trash-outline" label="Yeh hissa hatayein" onPress={() => setParts((all) => all.filter((x) => x.key !== p.key))} />}
          </Glass>
        </Rise>
      ))}
      {canSplit && shown.length < options.length && (
        <Button kind="quiet" icon="add" label={isMoneyIn(type) ? 'Doosre account mein bhi' : 'Doosre account se bhi'} onPress={() => setParts((all) => [...all, emptyPart(all.at(-1)!.key + 1)])} />
      )}
      {shown.length > 1 && <Text accessibilityLiveRegion="polite" style={[s.heading, s.money, { color: c.brand }]}>Total {formatPaisa(total)}</Text>}
      {options.length === 0 && trackedFrom && <Hint>Bank ka hisaab {formatDay(trackedFrom)} se shuru hai, is liye is purani tareekh par bank chunne ki zaroorat nahi.</Hint>}

      <Glass style={{ gap: 16 }}>
        {type === 'expense' && (
          <>
            {data?.categories.length === 0 && <Problem>Categories abhi download nahi hui. Ek dafa internet on karein.</Problem>}
            <Choices label="Category" value={categoryId} onChange={setCategoryId} options={(data?.categories ?? []).map((k) => [k.id, k.name] as const)} />
            {category?.hint && <Hint>{category.hint}</Hint>}
          </>
        )}
        <DayField label="Date" value={day} onChange={setDay} />
        <Field label="Memo (optional)" value={notes} onChangeText={setNotes} maxLength={1000} multiline placeholder={isTransfer ? 'Misaal: Ali ko bheje, us ne cash diya' : undefined} />
        {shown.length === 1 && <SlipPicker slip={shown[0]!.slip} onSlip={(slip) => change(shown[0]!.key, { slip })} onError={setError} />}
      </Glass>
      {error && <Problem>{error}</Problem>}
      <Button icon="checkmark" label="Save entry" onPress={() => void save()} />
    </Page>
  );
}
