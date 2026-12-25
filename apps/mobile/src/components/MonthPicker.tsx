import { formatMonth } from '@pocket-ledger/core';
import { Text, View } from 'react-native';
import { Button, s } from './ui';

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function MonthPicker({ month, max, onChange }: { month: string; max: string; onChange: (m: string) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Button kind="quiet" label="Previous" onPress={() => onChange(shiftMonth(month, -1))} />
      <Text style={s.heading}>{formatMonth(month)}</Text>
      <Button kind="quiet" label="Next" disabled={month >= max} onPress={() => onChange(shiftMonth(month, 1))} />
    </View>
  );
}
