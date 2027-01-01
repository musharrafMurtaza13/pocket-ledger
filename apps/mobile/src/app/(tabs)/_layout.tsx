import * as Haptics from 'expo-haptics';
import { Tabs } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/components/theme';
import { Icon, type IconName } from '@/components/ui';

const TABS: Record<string, [label: string, on: IconName, off: IconName]> = {
  index: ['Home', 'home', 'home-outline'],
  expenses: ['Kharcha', 'cart', 'cart-outline'],
  accounts: ['Accounts', 'people', 'people-outline'],
  banks: ['Banks', 'business', 'business-outline'],
  summary: ['Summary', 'bar-chart', 'bar-chart-outline'],
};

export default function TabsLayout() {
  const { c } = useTheme();
  return (
    <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.page } }}
      tabBar={({ state, emitter, navigateToTab }) => (
        <Bar current={state.routes[state.index]!.name} open={(name) => {
          const { key } = state.routes.find((r) => r.name === name)!;
          const event = emitter.emit({ type: 'tabPress', target: key, canPreventDefault: true });
          if (!event.defaultPrevented) navigateToTab(key);
        }} />
      )}>
      {Object.entries(TABS).map(([name, [title]]) => <Tabs.Screen key={name} name={name} options={{ title }} />)}
    </Tabs>
  );
}

/** Floats over the page like a piece of glass. */
function Bar({ current, open }: { current: string; open: (name: string) => void }) {
  const { c } = useTheme();
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={{
      position: 'absolute', left: 14, right: 14, bottom: bottom + 10, height: 66, borderRadius: 26, flexDirection: 'row', paddingHorizontal: 6,
      backgroundColor: c.bar, borderWidth: 1, borderColor: c.dark ? c.glassEdge : c.rule, boxShadow: '0 8 24 0 rgba(5,35,25,0.16)',
    }}>
      {Object.keys(TABS).map((name) => <Tab key={name} name={name} on={name === current} onPress={() => open(name)} />)}
    </View>
  );
}

function Tab({ name, on, onPress }: { name: string; on: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const [label, full, line] = TABS[name]!;
  const shown = useSharedValue(on ? 1 : 0);
  useEffect(() => { shown.value = withSpring(on ? 1 : 0, { damping: 16, stiffness: 220 }); }, [on, shown]);
  const pill = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ scaleX: 0.6 + 0.4 * shown.value }] }));
  return (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={label} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 }}
      onPress={() => { void Haptics.selectionAsync(); onPress(); }}>
      <View style={{ width: 52, height: 30, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View style={[{ position: 'absolute', inset: 0, borderRadius: 15, backgroundColor: c.tint }, pill]} />
        <Icon name={on ? full : line} size={21} color={on ? c.brand : c.soft} />
      </View>
      <Text numberOfLines={1} style={{ fontSize: 11.5, fontWeight: on ? '700' : '500', color: on ? c.brand : c.soft }}>{label}</Text>
    </Pressable>
  );
}
