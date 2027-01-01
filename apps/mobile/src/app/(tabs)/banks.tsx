import { formatPaisa, HINTS } from '@pocket-ledger/core';
import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { SyncBar } from '@/components/SyncBar';
import { useTheme } from '@/components/theme';
import { Boxes, Button, Hint, Icon, Page, Press, Rise, Top } from '@/components/ui';
import { WALLET_ICON } from '@/components/WalletChoice';
import { useLocal } from '@/lib/ledger';

export default function Banks() {
  const { c, s } = useTheme();
  const all = useLocal('wallets', (store) => store.wallets());
  const open = all?.filter((w) => !w.is_archived) ?? [];
  const hidden = all?.filter((w) => w.is_archived) ?? [];
  const row = (w: (typeof open)[number], i: number) => (
    <Rise key={w.id} order={i}>
      <Press onPress={() => router.push({ pathname: '/bank/[id]', params: { id: w.id } })} accessibilityLabel={`${w.name}, ${formatPaisa(w.balance_paisa)}`} style={[s.glass, { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 }]}>
        <View style={{ width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }}><Icon name={WALLET_ICON[w.kind]} size={22} color={c.brand} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text numberOfLines={1} style={s.hint}>{w.name}{w.is_archived ? ' (chhupa hua)' : ''}</Text>
          <Text style={[s.money, { fontSize: 20, fontWeight: '700', color: w.balance_paisa < 0 ? c.out : c.ink }]}>{formatPaisa(w.balance_paisa)}</Text>
        </View>
        <Icon name="chevron-forward" size={18} color={c.soft} />
      </Press>
    </Rise>
  );
  return (
    <Page tab>
      <Top title="Banks aur cash" />
      <SyncBar />
      <Hint>{HINTS.wallets}</Hint>
      {open.length > 1 && <Boxes items={[{ label: 'Sab mila kar', value: formatPaisa(open.reduce((sum, w) => sum + w.balance_paisa, 0)) }]} />}
      {open.map(row)}
      {open.length > 1 && <Button icon="swap-horizontal" label="Transfer" onPress={() => router.push({ pathname: '/add', params: { mode: 'transfer' } })} />}
      {all && <Button kind={all.length ? 'quiet' : 'main'} icon="add" label={all.length ? 'Add bank' : 'Bank aur cash add karein'} onPress={() => router.push('/add-bank')} />}
      {hidden.map(row)}
    </Page>
  );
}
