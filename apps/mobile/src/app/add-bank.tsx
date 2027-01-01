import { HINTS, parseBalance, toDay, type Wallet } from '@pocket-ledger/core';
import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Button, Choices, DayField, Field, Glass, Hint, Page, Problem, Top } from '@/components/ui';
import { useLedger, useLocal } from '@/lib/ledger';
import { addWallets } from '@/lib/wallets';

interface Row {
  id: string;
  name: string;
  kind: Wallet['kind'];
  opening: string;
}
const row = (name: string, kind: Wallet['kind']): Row => ({ id: Crypto.randomUUID(), name, kind, opening: '' });

export default function AddBank() {
  const wallets = useLocal('wallets', (store) => store.wallets());
  return <Page><Top back title="Bank aur cash" />{wallets && <Form first={wallets.length === 0} />}</Page>;
}

/** Name and balance for one or more accounts. A row without a balance is left out. */
function Form({ first }: { first: boolean }) {
  const { store, user, changed } = useLedger();
  // The ids are fixed here, so trying again after a lost reply does not add a bank twice.
  const [rows, setRows] = useState<Row[]>(() => (first ? [row('Meezan Bank', 'bank'), row('Bank AL Habib', 'bank'), row('Cash', 'cash')] : [row('', 'bank')]));
  const [day, setDay] = useState(toDay(new Date()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);
  const change = (id: string, next: Partial<Row>) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...next } : r)));

  async function save() {
    if (saving.current) return;
    const used = rows.filter((r) => r.opening.trim());
    if (!used.length) return setError('Kam se kam ek account ka balance likhein.');
    const ready: Wallet[] = [];
    for (const r of used) {
      const opening = parseBalance(r.opening);
      if (opening === null || !r.name.trim()) return setError('Naam aur balance likhein, misaal: 100,000. Balance 0 bhi ho sakta hai.');
      ready.push({ id: r.id, user_id: user.id, name: r.name.trim(), kind: r.kind, opening_paisa: opening, opening_on: day, is_archived: false });
    }
    saving.current = true;
    setBusy(true);
    setError(null);
    try {
      await addWallets(store, ready);
      changed();
      router.back();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
      saving.current = false;
    }
  }
  return (
    <>
      <Hint>{HINTS.walletOpening}{first ? ' Jo account nahi chahiye us ka balance khali chhor dein. Agar web par bank pehle add kar chuke hain to yahan dobara na karein, sync hone dein.' : ''}</Hint>
      {rows.map((r) => (
        <Glass key={r.id} style={{ gap: 14 }}>
          <Field label="Name" value={r.name} onChangeText={(name) => change(r.id, { name })} maxLength={60} placeholder="Meezan Bank" />
          {!first && <Choices label="Type" value={r.kind} onChange={(kind) => change(r.id, { kind })} options={[['bank', 'Bank'], ['cash', 'Cash']]} />}
          <Field money label="Balance (Rs.)" value={r.opening} onChangeText={(opening) => change(r.id, { opening })} keyboardType="decimal-pad" placeholder="100,000" />
        </Glass>
      ))}
      <DayField label="Yeh balance kis tareekh ka hai?" value={day} onChange={setDay} />
      <Hint>Sirf bank add karne ke liye internet chahiye. Us ke baad entries bina internet bhi hongi.</Hint>
      {error && <Problem>{error}</Problem>}
      <Button icon="checkmark" label={busy ? 'Save ho raha hai…' : 'Save'} disabled={busy} onPress={() => void save()} />
    </>
  );
}
