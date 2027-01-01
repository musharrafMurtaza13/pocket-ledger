import { formatPaisa, toDay, type WalletBalance } from '@pocket-ledger/core';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { EntryCard } from '@/components/EntryList';
import { SyncBar } from '@/components/SyncBar';
import { onHero, useTheme } from '@/components/theme';
import { Boxes, Heading, Icon, Page, Press, Rise, RoundButton, Top, type IconName } from '@/components/ui';
import { WALLET_ICON } from '@/components/WalletChoice';
import { useLocal } from '@/lib/ledger';

export default function Home() {
  const data = useLocal('home', async (store) => {
    const [boxes, recent, wallets] = await Promise.all([store.dashboard(toDay(new Date())), store.recentEntries(10), store.wallets()]);
    return { boxes, recent, wallets: wallets.filter((w) => !w.is_archived) };
  });
  return (
    <Page tab>
      <Top title="Pocket Ledger" right={<RoundButton icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} />} />
      <SyncBar />
      {data && (
        <>
          <Rise><Hero wallets={data.wallets} cash={data.boxes.cash} /></Rise>
          <Rise order={1} style={{ flexDirection: 'row', gap: 10 }}>
            <Action icon="cart-outline" label="Kharcha" mode="expense" />
            <Action icon="add" label="Money in" mode="cash" />
            {data.wallets.length > 1 && <Action icon="swap-horizontal" label="Transfer" mode="transfer" />}
          </Rise>
          <Boxes items={[
            { label: 'Lena hai', value: formatPaisa(data.boxes.receivable), tone: 'in' },
            { label: 'Dena hai', value: formatPaisa(data.boxes.payable), tone: 'out' },
            { label: 'Is mahine ka kharcha', value: formatPaisa(data.boxes.spent) },
          ]} />
          <Heading>Latest entries</Heading>
          <Rise order={3}><EntryCard rows={data.recent} empty="Abhi koi entry nahi. Kharcha ya Money in se shuru karein." /></Rise>
        </>
      )}
    </Page>
  );
}

function Hero({ wallets, cash }: { wallets: WalletBalance[]; cash: number }) {
  const { c } = useTheme();
  const total = wallets.length ? wallets.reduce((sum, w) => sum + w.balance_paisa, 0) : cash;
  return (
    <LinearGradient colors={c.hero as [string, string, string]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 26, paddingVertical: 20, gap: 16, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', width: 220, height: 220, borderRadius: 110, right: -70, top: -90, backgroundColor: 'rgba(255,255,255,0.07)' }} />
      <View style={{ position: 'absolute', width: 150, height: 150, borderRadius: 75, right: 70, bottom: -95, backgroundColor: 'rgba(255,255,255,0.05)' }} />
      <View style={{ paddingHorizontal: 20, gap: 4 }}>
        <Text style={{ fontSize: 14, color: onHero.soft }}>{wallets.length ? 'Bank aur cash mila kar' : 'Cash in hand'}</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 34, fontWeight: '700', color: onHero.text, fontVariant: ['tabular-nums'], letterSpacing: -0.5 }}>{formatPaisa(total)}</Text>
      </View>
      {wallets.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 10 }}>
          {wallets.map((w) => (
            <Press key={w.id} onPress={() => router.push({ pathname: '/bank/[id]', params: { id: w.id } })} accessibilityLabel={`${w.name}, ${formatPaisa(w.balance_paisa)}`}
              style={{ padding: 12, minWidth: 138, gap: 4, borderRadius: 16, borderWidth: 1, borderColor: onHero.edge, backgroundColor: onHero.glass }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name={WALLET_ICON[w.kind]} size={14} color={onHero.soft} />
                <Text numberOfLines={1} style={{ fontSize: 13, color: onHero.soft }}>{w.name}</Text>
              </View>
              <Text style={{ fontSize: 16, fontWeight: '700', color: onHero.text, fontVariant: ['tabular-nums'] }}>{formatPaisa(w.balance_paisa)}</Text>
            </Press>
          ))}
        </ScrollView>
      ) : (
        <Press onPress={() => router.push('/add-bank')} style={{ marginHorizontal: 20, minHeight: 46, borderRadius: 16, borderWidth: 1, borderColor: onHero.edge, backgroundColor: onHero.glass, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: onHero.text, fontWeight: '600' }}>Meezan, Bank AL Habib aur Cash add karein</Text>
        </Press>
      )}
    </LinearGradient>
  );
}

function Action({ icon, label, mode }: { icon: IconName; label: string; mode: string }) {
  const { c, s } = useTheme();
  return (
    <View style={{ flex: 1 }}>
      <Press onPress={() => router.push({ pathname: '/add', params: { mode } })} style={[s.glass, { minHeight: 84, alignItems: 'center', justifyContent: 'center', gap: 7 }]}>
        <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={20} color={c.onBrand} /></View>
        <Text style={s.label}>{label}</Text>
      </Press>
    </View>
  );
}
