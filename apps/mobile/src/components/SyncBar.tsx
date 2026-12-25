import { HINTS } from '@pocket-ledger/core';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useLedger, useLocal } from '@/lib/ledger';
import { color } from './theme';
import { s } from './ui';

/** Says in one line whether everything is safe on the server. */
export function SyncBar() {
  const { syncState, syncNow } = useLedger();
  const counts = useLocal('outbox', (store) => store.outboxCounts());
  const waiting = counts?.pending ?? 0;
  const blocked = counts?.blocked ?? 0;

  if (blocked) return <Bar text={`${blocked} item sync nahi hua. Settings mein dekhein.`} action="Open" onPress={() => router.navigate('/settings')} bad />;
  if (syncState === 'sign-in-needed') return <Bar text="Sync ke liye dobara sign in karein." action="Sign in" onPress={() => router.navigate('/login')} bad />;
  if (syncState === 'offline') return <Bar text={waiting ? `${HINTS.offline} (${waiting} waiting)` : HINTS.offline} />;
  if (syncState === 'error') return <Bar text="Sync mein masla aaya." action="Try again" onPress={syncNow} bad />;
  if (waiting) return <Bar text={`Sync ho raha hai (${waiting} waiting)`} />;
  return null;
}

function Bar({ text, action, onPress, bad }: { text: string; action?: string; onPress?: () => void; bad?: boolean }) {
  return (
    <View accessibilityLiveRegion="polite" style={[s.panel, { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, minHeight: 44, backgroundColor: color.tint }]}>
      <Text style={{ flex: 1, paddingVertical: 8, color: bad ? color.out : color.ink }}>{text}</Text>
      {action && <Pressable accessibilityRole="button" onPress={onPress} hitSlop={12}><Text style={{ color: color.brand, fontWeight: '600' }}>{action}</Text></Pressable>}
    </View>
  );
}
