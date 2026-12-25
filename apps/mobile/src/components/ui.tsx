import { formatDay, isDay, toDay } from '@pocket-ledger/core';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { color } from './theme';

export function Page({ children }: { children: ReactNode }) {
  return <ScrollView style={{ backgroundColor: color.page }} contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">{children}</ScrollView>;
}
export const Title = ({ children }: { children: ReactNode }) => <Text accessibilityRole="header" style={s.title}>{children}</Text>;
export const Heading = ({ children }: { children: ReactNode }) => <Text accessibilityRole="header" style={s.heading}>{children}</Text>;
export const Hint = ({ children }: { children: ReactNode }) => <Text style={s.hint}>{children}</Text>;
export const Problem = ({ children }: { children: ReactNode }) => <Text accessibilityRole="alert" style={s.problem}>{children}</Text>;

export function Button({ label, onPress, kind = 'main', disabled }: {
  label: string; onPress: () => void; kind?: 'main' | 'quiet' | 'danger'; disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
      style={({ pressed }) => [s.button, kind === 'quiet' && s.quiet, kind === 'danger' && { backgroundColor: color.out }, (pressed || disabled) && { opacity: 0.6 }]}>
      <Text style={[s.buttonText, kind === 'quiet' && { color: color.ink }]}>{label}</Text>
    </Pressable>
  );
}

export function Boxes({ items }: { items: { label: string; value: string; tone?: 'in' | 'out' }[] }) {
  return (
    <View style={s.boxes}>
      {items.map((i) => (
        <View key={i.label} style={s.box}>
          <Text style={s.small}>{i.label}</Text>
          <Text style={[s.boxValue, i.tone && { color: color[i.tone] }]} numberOfLines={1} adjustsFontSizeToFit>{i.value}</Text>
        </View>
      ))}
    </View>
  );
}

export function Choices<T extends string>({ value, options, onChange }: { value: T | null; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <View style={s.choices}>
      {options.map(([v, label]) => {
        const on = v === value;
        return (
          <Pressable key={v} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => onChange(v)} style={[s.choice, on && s.choiceOn]}>
            <Text style={{ color: on ? '#fff' : color.ink, fontWeight: on ? '600' : '400' }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Field({ label, ...input }: { label: string } & TextInputProps) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={color.soft} style={[s.input, input.multiline && { minHeight: 72, textAlignVertical: 'top' }]} {...input} />
    </View>
  );
}

export function DayField({ label, value, onChange }: { label: string; value: string; onChange: (day: string) => void }) {
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  const open = () =>
    DateTimePickerAndroid.open({
      value: new Date(y, m - 1, d),
      mode: 'date',
      maximumDate: new Date(),
      onValueChange: (_event, date) => {
        const day = toDay(date);
        if (isDay(day)) onChange(day);
      },
    });
  return (
    <View style={{ gap: 4, flex: 1 }}>
      <Text style={s.label}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${formatDay(value)}`} onPress={open} style={[s.input, { justifyContent: 'center' }]}>
        <Text style={{ color: color.ink, fontSize: 16 }}>{formatDay(value)}</Text>
      </Pressable>
    </View>
  );
}

export interface Col<T> {
  head: string;
  width: number;
  number?: boolean;
  cell: (row: T) => string;
  strong?: boolean;
}
/** A real ledger table. It scrolls sideways on narrow phones instead of cutting amounts. */
export function Table<T>({ columns, rows, rowKey, muted, struck, onPress, empty }: {
  columns: Col<T>[]; rows: T[]; rowKey: (r: T) => string; muted?: (r: T) => boolean; struck?: (r: T) => boolean; onPress?: (r: T) => void; empty: string;
}) {
  if (!rows.length) return <View style={[s.panel, { padding: 14 }]}><Text style={s.hint}>{empty}</Text></View>;
  return (
    <ScrollView horizontal style={s.panel} contentContainerStyle={{ minWidth: '100%' }}>
      <View style={{ minWidth: '100%' }}>
        <View style={s.row}>
          {columns.map((c) => <Text key={c.head} style={[s.cell, s.small, { width: c.width, flexGrow: c.width }, c.number && s.right]}>{c.head}</Text>)}
        </View>
        {rows.map((r) => (
          <Pressable key={rowKey(r)} disabled={!onPress} onPress={() => onPress?.(r)} android_ripple={{ color: color.tint }} style={s.row}
            accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={columns.map((c) => `${c.head} ${c.cell(r)}`).join(', ')}>
            {columns.map((c) => (
              <Text key={c.head} numberOfLines={2}
                style={[s.cell, { width: c.width, flexGrow: c.width }, c.number && s.right, c.strong && { fontWeight: '600' }, muted?.(r) && { color: color.soft }, struck?.(r) && { textDecorationLine: 'line-through' }]}>
                {c.cell(r)}
              </Text>
            ))}
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

export const s = StyleSheet.create({
  page: { padding: 16, gap: 14, paddingBottom: 40 },
  title: { fontSize: 24, fontWeight: '700', color: color.ink },
  heading: { fontSize: 16, fontWeight: '600', color: color.ink, marginTop: 6 },
  hint: { fontSize: 14, color: color.soft, lineHeight: 20 },
  problem: { fontSize: 14, color: color.out },
  small: { fontSize: 12, color: color.soft },
  label: { fontSize: 14, fontWeight: '500', color: color.ink },
  panel: { backgroundColor: color.paper, borderWidth: 1, borderColor: color.rule, borderRadius: 6 },
  button: { minHeight: 48, paddingHorizontal: 18, borderRadius: 6, backgroundColor: color.brand, alignItems: 'center', justifyContent: 'center' },
  quiet: { backgroundColor: color.paper, borderWidth: 1, borderColor: color.rule },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  boxes: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  box: { flexGrow: 1, flexBasis: '45%', padding: 12, backgroundColor: color.paper, borderWidth: 1, borderColor: color.rule, borderRadius: 6 },
  boxValue: { fontSize: 19, fontWeight: '700', color: color.ink, marginTop: 2, fontVariant: ['tabular-nums'] },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 6, borderWidth: 1, borderColor: color.rule, backgroundColor: color.paper },
  choiceOn: { backgroundColor: color.brand, borderColor: color.brand },
  input: { minHeight: 48, paddingHorizontal: 12, borderRadius: 6, borderWidth: 1, borderColor: color.rule, backgroundColor: color.paper, fontSize: 16, color: color.ink },
  row: { flexDirection: 'row', minHeight: 44, alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.rule },
  cell: { paddingHorizontal: 8, paddingVertical: 8, fontSize: 14, color: color.ink },
  right: { textAlign: 'right', fontVariant: ['tabular-nums'] },
});
