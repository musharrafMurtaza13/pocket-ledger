import { formatDay, formatMonth, formatPaisa, monthRange, parseBalance, toDay, type WalletBalance, type WalletRow } from '@pocket-ledger/core';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { EntryScreen } from '@/components/EntryList';
import { MonthPicker } from '@/components/MonthPicker';
import { SyncBar } from '@/components/SyncBar';
import { useTheme } from '@/components/theme';
import { Boxes, Button, DayField, Field, Glass, Hint, Page, Problem, RoundButton, Top } from '@/components/ui';
import { useLedger, useLocal } from '@/lib/ledger';
import { updateWallet } from '@/lib/wallets';

const sum = (rows: WalletRow[]) => rows.reduce((total, e) => total + e.wallet_delta_paisa, 0);

export default function Bank() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const thisMonth = toDay(new Date()).slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [editing, setEditing] = useState(false);
  const data = useLocal(`bank ${id}`, async (store) => ({ wallet: (await store.wallets()).find((w) => w.id === id), ledger: await store.walletLedger(id), wallets: await store.wallets() }));
  if (!data?.wallet) return <Page><Top back title="Bank" />{data && <Problem>Yeh account nahi mila.</Problem>}</Page>;

  const { wallet } = data;
  const { from, to } = monthRange(month);
  const live = data.ledger.filter((e) => e.state === 'posted');
  const opening = wallet.opening_paisa + sum(live.filter((e) => e.occurred_on < from));
  const inMonth = live.filter((e) => e.occurred_on >= from && e.occurred_on <= to);
  const came = sum(inMonth.filter((e) => e.wallet_delta_paisa > 0));
  const went = -sum(inMonth.filter((e) => e.wallet_delta_paisa < 0));
  let running = opening;
  const rows = inMonth.map((e) => ({ ...e, running_balance_paisa: (running += e.wallet_delta_paisa) })).reverse();
  const started = wallet.opening_on <= to;
  const canTransfer = !wallet.is_archived && data.wallets.filter((w) => !w.is_archived).length > 1;
  return (
    <EntryScreen rows={rows} place="bank" empty={started ? 'Is mahine koi entry nahi.' : `Yeh account ${formatDay(wallet.opening_on)} se shuru hua.`} header={
      <>
        <Top back title={wallet.name} right={<RoundButton icon={editing ? 'close' : 'create-outline'} label={editing ? 'Close' : 'Naam ya opening balance badlein'} onPress={() => setEditing(!editing)} />} />
        <SyncBar />
        {editing && <Details wallet={wallet} firstEntry={live[0]?.occurred_on} onDone={() => setEditing(false)} />}
        <MonthPicker month={month} max={thisMonth} onChange={setMonth} />
        {started && (
          <Boxes items={[
            { label: `Balance, ${formatMonth(month)}`, value: formatPaisa(opening + came - went) },
            { label: 'Opening', value: formatPaisa(opening) },
            { label: 'Aaye (in)', value: formatPaisa(came), tone: 'in' },
            { label: 'Gaye (out)', value: formatPaisa(went), tone: 'out' },
          ]} />
        )}
        {canTransfer && <Button icon="swap-horizontal" label="Transfer" onPress={() => router.push({ pathname: '/add', params: { mode: 'transfer', from: id } })} />}
        <Hint>Hisaab {formatDay(wallet.opening_on)} se shuru, us waqt balance {formatPaisa(wallet.opening_paisa)} tha.</Hint>
      </>
    } />
  );
}

function Details({ wallet, firstEntry, onDone }: { wallet: WalletBalance; firstEntry?: string; onDone: () => void }) {
  const { store, changed } = useLedger();
  const { c, s } = useTheme();
  const before = formatPaisa(wallet.opening_paisa, { prefix: false });
  const [name, setName] = useState(wallet.name);
  const [text, setText] = useState(before);
  const [day, setDay] = useState(wallet.opening_on);
  const [hide, setHide] = useState(wallet.is_archived);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    // An untouched figure is kept as it is, so an overdrawn one set in the database survives.
    const opening = text === before ? wallet.opening_paisa : parseBalance(text);
    if (!name.trim() || opening === null) return setError('Naam aur balance likhein, misaal: 100,000. Balance 0 bhi ho sakta hai.');
    if (firstEntry && day > firstEntry) return setError(`Is account ki pehli entry ${formatDay(firstEntry)} ki hai. Tareekh us ke baad ki nahi ho sakti.`);
    if (hide && !wallet.is_archived && wallet.balance_paisa - wallet.opening_paisa + opening !== 0) {
      return setError('Chhupane se pehle is account ka balance 0 karein, misaal: baqi paise doosre bank mein transfer karein.');
    }
    setBusy(true);
    setError(null);
    try {
      await updateWallet(store, { ...wallet, name, opening_paisa: opening, opening_on: day, is_archived: hide });
      changed();
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <Glass style={{ gap: 14 }}>
      <Field label="Name" value={name} onChangeText={setName} maxLength={60} />
      <Field money label="Opening balance (Rs.)" value={text} onChangeText={setText} keyboardType="decimal-pad" />
      <DayField label="Is tareekh se" value={day} onChange={setDay} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text style={[s.text, { flex: 1 }]}>List se chhupayein (account band ho gaya)</Text>
        <Switch accessibilityLabel="List se chhupayein" value={hide} onValueChange={setHide} trackColor={{ true: c.brand, false: c.rule }} thumbColor="#FFFFFF" />
      </View>
      <Hint>Is tabdeeli ke liye internet chahiye.</Hint>
      {error && <Problem>{error}</Problem>}
      <Button label={busy ? 'Save ho raha hai…' : 'Save changes'} disabled={busy} onPress={() => void save()} />
    </Glass>
  );
}
