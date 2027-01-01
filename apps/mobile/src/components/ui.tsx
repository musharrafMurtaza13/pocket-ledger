import { formatDay, formatPaisa, isDay, parseRupees, toDay } from '@pocket-ledger/core';
import Ionicons from '@expo/vector-icons/Ionicons';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, type ComponentProps, type ReactNode } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type PressableProps, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from './theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export const Icon = ({ name, size = 20, color }: { name: IconName; size?: number; color: string }) => <Ionicons name={name} size={size} color={color} />;
/** Room for the floating tab bar. */
export const TAB_SPACE = 96;

/** The soft green light behind every screen. */
export function Backdrop({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  const inset = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <LinearGradient colors={c.wash as [string, string, string]} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 420 }} pointerEvents="none" />
      {children}
      {/* Keeps the clock readable when the page scrolls under it. */}
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: inset.top, backgroundColor: c.wash[0], opacity: 0.94 }} />
    </View>
  );
}

/** Space around a screen's content. Tabs have no system header, so they keep clear of the status bar. */
export function usePagePadding(tab: boolean) {
  const inset = useSafeAreaInsets();
  return { paddingHorizontal: 16, paddingTop: inset.top + 12, gap: 14, paddingBottom: inset.bottom + (tab ? TAB_SPACE : 28) };
}

export function Page({ children, tab = false }: { children: ReactNode; tab?: boolean }) {
  const padding = usePagePadding(tab);
  return (
    <Backdrop>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={padding} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</ScrollView>
      </KeyboardAvoidingView>
    </Backdrop>
  );
}

/** Screen title. Away from the tabs it carries the back button. */
export function Top({ title, back = false, right }: { title: string; back?: boolean; right?: ReactNode }) {
  const { c, s } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46 }}>
      {back && <RoundButton icon="arrow-back" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />}
      <Text accessibilityRole="header" numberOfLines={1} style={[s.title, { flex: 1 }, back && { fontSize: 21 }, { color: c.ink }]}>{title}</Text>
      {right}
    </View>
  );
}
export const Heading = ({ children }: { children: ReactNode }) => <Text accessibilityRole="header" style={[useTheme().s.heading, { marginTop: 6 }]}>{children}</Text>;
export const Hint = ({ children }: { children: ReactNode }) => <Text style={useTheme().s.hint}>{children}</Text>;
export function Problem({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 8, padding: 12, borderRadius: 14, backgroundColor: c.outTint }}>
      <Icon name="alert-circle" color={c.out} size={18} />
      <Text accessibilityRole="alert" style={{ flex: 1, fontSize: 14, lineHeight: 20, color: c.out }}>{children}</Text>
    </View>
  );
}

const PressableView = Animated.createAnimatedComponent(Pressable);
/** Gives a little under the finger. Runs off the JS thread, so it stays smooth while the app is busy. */
export function Press({ style, children, ...props }: Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const scale = useSharedValue(1);
  const moving = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <PressableView accessibilityRole="button" {...props} style={[style, moving, props.disabled && { opacity: 0.5 }]}
      onPressIn={() => { scale.value = withTiming(0.965, { duration: 80 }); }} onPressOut={() => { scale.value = withSpring(1, { damping: 14, stiffness: 260 }); }}>
      {children}
    </PressableView>
  );
}

/**
 * Comes up softly when a screen opens. It only moves and never fades from
 * nothing: on a busy phone a missed animation must not hide the figures.
 * Android's "remove animations" setting turns it off.
 */
export function Rise({ order = 0, children, style }: { order?: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const y = useSharedValue(18);
  useEffect(() => { y.value = withDelay(Math.min(order, 6) * 40, withTiming(0, { duration: 280, easing: Easing.out(Easing.cubic) })); }, [order, y]);
  const moving = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={[style, moving]}>{children}</Animated.View>;
}

export const Glass = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[useTheme().s.glass, { padding: 16 }, style]}>{children}</View>;

export function Button({ label, onPress, kind = 'main', icon, disabled, grow }: {
  label: string; onPress: () => void; kind?: 'main' | 'quiet' | 'danger'; icon?: IconName; disabled?: boolean; grow?: boolean;
}) {
  const { c, s } = useTheme();
  const text = kind === 'main' ? c.onBrand : kind === 'danger' ? c.out : c.ink;
  return (
    <Press onPress={onPress} disabled={disabled} style={[grow && { flex: 1 }, {
      minHeight: 50, paddingHorizontal: 18, borderRadius: 16, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center',
      backgroundColor: kind === 'main' ? c.brand : kind === 'danger' ? c.outTint : c.glass,
    }, kind === 'quiet' && { borderWidth: 1, borderColor: c.dark ? c.glassEdge : c.rule }]}>
      {icon && <Icon name={icon} color={text} size={19} />}
      <Text style={[s.text, { color: text, fontSize: 16, fontWeight: '600' }]}>{label}</Text>
    </Press>
  );
}

export function RoundButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { c, s } = useTheme();
  return (
    <Press accessibilityLabel={label} onPress={onPress} hitSlop={6} style={[s.glass, { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }]}>
      <Icon name={icon} color={c.ink} />
    </Press>
  );
}

export interface BoxItem { label: string; value: string; tone?: 'in' | 'out' }
export function Boxes({ items }: { items: BoxItem[] }) {
  const { c, s } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {items.map((i, n) => (
        <Rise key={i.label} order={n} style={{ flexGrow: 1, flexBasis: '45%' }}>
          <View style={[s.glass, { padding: 14, gap: 3 }]}>
            <Text style={s.small} numberOfLines={1}>{i.label}</Text>
            <Text style={[s.money, { fontSize: 18, fontWeight: '700', color: i.tone ? c[i.tone] : c.ink }]} numberOfLines={1} adjustsFontSizeToFit>{i.value}</Text>
          </View>
        </Rise>
      ))}
    </View>
  );
}

export function Choices<T extends string>({ label, value, options, onChange }: { label?: string; value: T | null; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  const { c, s } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      {label && <Text style={s.label}>{label}</Text>}
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map(([v, text]) => {
          const on = v === value;
          return (
            <Press key={v} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => { void Haptics.selectionAsync(); onChange(v); }}
              style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: on ? c.brand : c.rule, backgroundColor: on ? c.brand : c.field }}>
              <Text style={{ fontSize: 15, color: on ? c.onBrand : c.ink, fontWeight: on ? '700' : '500' }}>{text}</Text>
            </Press>
          );
        })}
      </View>
    </View>
  );
}

/** `money` reads the typed amount back with commas, so an extra zero is easy to see. */
export function Field({ label, big, money, ...input }: { label: string; big?: boolean; money?: boolean } & TextInputProps) {
  const { c, s } = useTheme();
  const paisa = money ? parseRupees(input.value ?? '') : null;
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
        <Text style={s.label}>{label}</Text>
        {paisa !== null && <Text style={[s.label, s.money, { color: c.brand }]}>{formatPaisa(paisa)}</Text>}
      </View>
      <TextInput accessibilityLabel={label} placeholderTextColor={c.soft} cursorColor={c.brand} selectionColor={c.brand}
        style={[s.input, big && { fontSize: 28, fontWeight: '700', minHeight: 64 }, input.multiline && { minHeight: 76, paddingTop: 12, textAlignVertical: 'top' }]} {...input} />
    </View>
  );
}

export function DayField({ label, value, onChange }: { label: string; value: string; onChange: (day: string) => void }) {
  const { c, s } = useTheme();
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
    <View style={{ gap: 6, flexGrow: 1 }}>
      <Text style={s.label}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${formatDay(value)}`} onPress={open} style={[s.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
        <Text style={{ color: c.ink, fontSize: 16 }}>{value === toDay(new Date()) ? `Aaj, ${formatDay(value)}` : formatDay(value)}</Text>
        <Icon name="calendar-outline" color={c.soft} size={18} />
      </Pressable>
    </View>
  );
}

export function Chip({ text, tone, icon }: { text: string; tone: 'wait' | 'out' | 'in' | 'soft'; icon?: IconName }) {
  const { c } = useTheme();
  const ink = tone === 'soft' ? c.soft : c[tone];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: tone === 'soft' ? c.rule : c[`${tone}Tint`] }}>
      {icon && <Icon name={icon} size={12} color={ink} />}
      <Text style={{ fontSize: 12, fontWeight: '600', color: ink }}>{text}</Text>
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
/** For wide figures. It scrolls sideways on narrow phones instead of cutting amounts. */
export function Table<T>({ columns, rows, rowKey, empty }: { columns: Col<T>[]; rows: T[]; rowKey: (r: T) => string; empty: string }) {
  const { c, s } = useTheme();
  if (!rows.length) return <Glass><Text style={s.hint}>{empty}</Text></Glass>;
  const row = { flexDirection: 'row', minHeight: 44, alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.rule } as const;
  return (
    <ScrollView horizontal style={s.glass} contentContainerStyle={{ minWidth: '100%', paddingHorizontal: 6 }}>
      <View style={{ minWidth: '100%' }}>
        <View style={row}>
          {columns.map((k) => <Text key={k.head} style={[s.small, { padding: 8, fontWeight: '600', width: k.width, flexGrow: k.width }, k.number && { textAlign: 'right' }]}>{k.head}</Text>)}
        </View>
        {rows.map((r) => (
          <View key={rowKey(r)} style={row}>
            {columns.map((k) => (
              <Text key={k.head} numberOfLines={3} style={[s.money, { padding: 8, fontSize: 14, color: c.ink, width: k.width, flexGrow: k.width }, k.number && { textAlign: 'right' }, k.strong && { fontWeight: '700' }]}>{k.cell(r)}</Text>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
