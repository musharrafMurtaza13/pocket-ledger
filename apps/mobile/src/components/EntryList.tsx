import { ENTRY_LABELS, formatDay, formatPaisa, isMoneyIn, type EntryType, type EntryView } from '@pocket-ledger/core';
import { router } from 'expo-router';
import { memo, type ReactElement } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from './theme';
import { Backdrop, Chip, Glass, Icon, usePagePadding, type IconName } from './ui';

export const amount = (paisa: number) => formatPaisa(paisa, { prefix: false });
export const typeName = (e: EntryView) => ENTRY_LABELS[e.entry_type].label;
export const entryFor = (e: EntryView) =>
  e.entry_type === 'transfer' ? `${e.wallet_name ?? ''} → ${e.to_wallet_name ?? ''}` : (e.counterparty_name ?? e.category_name ?? 'Money in');

const ICONS: Record<EntryType, IconName> = {
  expense: 'cart-outline', sent: 'arrow-up', returned: 'arrow-down', borrowed: 'arrow-down', repaid: 'arrow-up', cash_in: 'wallet-outline', transfer: 'swap-horizontal',
};
export type Line = EntryView & { running_balance_paisa?: number; wallet_delta_paisa?: number };
/** Inside one account or bank its own name on every line says nothing, so it is left out. */
export type Place = 'all' | 'account' | 'bank';

/** What has happened to an entry on its way to the server. Nothing is shown once it is safe there. */
export function SyncChip({ entry }: { entry: EntryView }) {
  if (entry.is_blocked) return <Chip text="Ruk gayi" tone="out" icon="alert-circle" />;
  if (entry.is_pending) return <Chip text="Pending" tone="wait" icon="time-outline" />;
  return null;
}

/** One entry. It does not read any data itself, so a long list scrolls smoothly. */
export const EntryLine = memo(function EntryLine({ entry: e, place, last }: { entry: Line; place: Place; last?: boolean }) {
  const { c, s } = useTheme();
  const transferIn = place === 'bank' && e.entry_type === 'transfer' && (e.wallet_delta_paisa ?? 0) * (e.reverses_id ? -1 : 1) > 0;
  const comesIn = isMoneyIn(e.entry_type) || transferIn;
  const neutral = e.entry_type === 'transfer' && place !== 'bank';
  const off = e.state !== 'posted';
  const tone = off ? c.soft : neutral ? c.ink : comesIn ? c.in : c.out;
  const sign = neutral ? '' : comesIn === !e.reverses_id ? '+' : '−';
  const title = place === 'account' ? typeName(e) : entryFor(e);
  const sub = [formatDay(e.occurred_on).slice(0, 6), place !== 'account' && e.counterparty_name ? typeName(e) : '', place !== 'bank' && e.entry_type !== 'transfer' ? e.wallet_name : ''].filter(Boolean).join(' · ');
  return (
    <Pressable accessibilityRole="button" android_ripple={{ color: c.tint }} onPress={() => router.push({ pathname: '/entry/[id]', params: { id: e.id } })}
      accessibilityLabel={`${title}, ${sub}, ${sign} ${formatPaisa(e.amount_paisa)}${e.is_pending ? ', pending' : ''}${e.state === 'voided' ? ', void' : ''}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11, minHeight: 62, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: c.rule }}>
      <View style={{ width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: off || neutral ? c.rule : comesIn ? c.inTint : c.outTint }}>
        <Icon name={transferIn ? 'arrow-down' : ICONS[e.entry_type]} size={18} color={tone} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={[s.text, { fontWeight: '600' }, off && { color: c.soft }, e.state === 'voided' && { textDecorationLine: 'line-through' }]}>{title}</Text>
        <Text numberOfLines={1} style={s.small}>{sub}</Text>
        {!!e.notes && <Text numberOfLines={1} style={s.small}>{e.notes}</Text>}
        {(!!e.is_pending || e.receipt_count > 0 || e.state === 'void_entry') && (
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 2 }}>
            <SyncChip entry={e} />
            {e.receipt_count > 0 && <Chip text="Slip" tone="soft" icon="image-outline" />}
            {e.state === 'void_entry' && <Chip text="Void" tone="soft" />}
          </View>
        )}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text style={[s.money, { fontSize: 16, fontWeight: '700', color: tone }, e.state === 'voided' && { textDecorationLine: 'line-through' }]}>{sign}{amount(e.amount_paisa)}</Text>
        {e.running_balance_paisa !== undefined && <Text style={[s.small, s.money]}>Bal {amount(e.running_balance_paisa)}</Text>}
      </View>
    </Pressable>
  );
});

/** A short list inside another screen. */
export function EntryCard({ rows, place = 'all', empty }: { rows: Line[]; place?: Place; empty: string }) {
  const { s } = useTheme();
  if (!rows.length) return <Glass><Text style={s.hint}>{empty}</Text></Glass>;
  return <View style={[s.glass, { overflow: 'hidden' }]}>{rows.map((e, i) => <EntryLine key={e.id} entry={e} place={place} last={i === rows.length - 1} />)}</View>;
}

/** A whole screen that ends in a long list. Only the lines on screen are drawn, so years of entries stay fast. */
export function EntryScreen({ rows, place, empty, header, tab = false }: { rows: Line[]; place: Place; empty: string; header: ReactElement; tab?: boolean }) {
  const { c, s } = useTheme();
  const { gap, ...padding } = usePagePadding(tab);
  return (
    <Backdrop>
      <FlatList data={rows} keyExtractor={(e) => e.id} contentContainerStyle={padding} showsVerticalScrollIndicator={false} initialNumToRender={12} windowSize={7}
        ListHeaderComponent={<View style={{ gap, marginBottom: gap }}>{header}</View>}
        ListEmptyComponent={<Glass><Text style={s.hint}>{empty}</Text></Glass>}
        renderItem={({ item, index }) => {
          const [first, last] = [index === 0, index === rows.length - 1];
          return (
            <View style={{
              backgroundColor: c.glass, borderColor: c.glassEdge, borderLeftWidth: 1, borderRightWidth: 1, borderTopWidth: first ? 1 : 0, borderBottomWidth: last ? 1 : 0, overflow: 'hidden',
              borderTopLeftRadius: first ? 20 : 0, borderTopRightRadius: first ? 20 : 0, borderBottomLeftRadius: last ? 20 : 0, borderBottomRightRadius: last ? 20 : 0,
            }}>
              <EntryLine entry={item} place={place} last={last} />
            </View>
          );
        }} />
    </Backdrop>
  );
}
