import { formatMonth } from '@pocket-ledger/core';
import { Text, View } from 'react-native';
import { useTheme } from './theme';
import { Icon, Press, type IconName } from './ui';

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function MonthPicker({ month, max, onChange }: { month: string; max: string; onChange: (m: string) => void }) {
  const { c, s } = useTheme();
  const step = (icon: IconName, label: string, by: number, disabled = false) => (
    <Press accessibilityLabel={label} disabled={disabled} onPress={() => onChange(shiftMonth(month, by))} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} color={c.ink} />
    </Press>
  );
  return (
    <View style={[s.glass, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
      {step('chevron-back', 'Previous month', -1)}
      <Text style={s.heading}>{formatMonth(month)}</Text>
      {step('chevron-forward', 'Next month', 1, month >= max)}
    </View>
  );
}
