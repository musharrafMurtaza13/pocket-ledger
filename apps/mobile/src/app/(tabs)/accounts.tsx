import { balanceCaption, formatPaisa, HINTS } from '@pocket-ledger/core';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { SyncBar } from '@/components/SyncBar';
import { useTheme } from '@/components/theme';
import { Button, Field, Glass, Hint, Icon, Page, Press, Problem, Rise, Top } from '@/components/ui';
import { useLedger, useLocal } from '@/lib/ledger';

export default function Accounts() {
  const { store, changed } = useLedger();
  const { c, s } = useTheme();
  const accounts = useLocal('accounts', (db) => db.accounts());
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function add() {
    if (!name.trim()) return setError('Naam likhein, misaal: Huzaifa.');
    try {
      await store.addCounterparty({ name, phone });
      setName('');
      setPhone('');
      setError(null);
      setAdding(false);
      changed();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Page tab>
      <Top title="Accounts" />
      <SyncBar />
      <Hint>{HINTS.accounts}</Hint>
      <Button icon={adding ? 'close' : 'person-add-outline'} kind={adding ? 'quiet' : 'main'} label={adding ? 'Band karein' : 'Naya account'} onPress={() => setAdding(!adding)} />
      {adding && (
        <Rise>
          <Glass style={{ gap: 14 }}>
            <Field label="Name" value={name} onChangeText={setName} maxLength={80} placeholder="Huzaifa" autoFocus />
            <Field label="Phone (optional)" value={phone} onChangeText={setPhone} maxLength={20} keyboardType="phone-pad" />
            {error && <Problem>{error}</Problem>}
            <Button label="Save account" onPress={() => void add()} />
          </Glass>
        </Rise>
      )}
      {accounts?.length === 0 && !adding && <Glass><Text style={s.hint}>Abhi koi account nahi.</Text></Glass>}
      <View style={{ gap: 10 }}>
        {accounts?.map((a, i) => {
          const tone = a.balance_paisa > 0 ? c.in : a.balance_paisa < 0 ? c.out : c.soft;
          return (
            <Rise key={a.id} order={i}>
              <Press onPress={() => router.push({ pathname: '/account/[id]', params: { id: a.id } })} accessibilityLabel={`${a.name}, ${balanceCaption(a.name, a.balance_paisa)}, ${formatPaisa(Math.abs(a.balance_paisa))}`}
                style={[s.glass, { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }]}>
                <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }}>
                  <Text style={{ fontSize: 18, fontWeight: '700', color: c.brand }}>{a.name.slice(0, 1).toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text numberOfLines={1} style={[s.text, { fontSize: 16, fontWeight: '600' }]}>{a.name}</Text>
                  <Text numberOfLines={1} style={s.small}>{balanceCaption(a.name, a.balance_paisa)}</Text>
                </View>
                <Text style={[s.money, { fontSize: 16, fontWeight: '700', color: tone }]}>{formatPaisa(Math.abs(a.balance_paisa))}</Text>
                <Icon name="chevron-forward" size={16} color={c.soft} />
              </Press>
            </Rise>
          );
        })}
      </View>
    </Page>
  );
}
