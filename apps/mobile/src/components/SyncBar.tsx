import { HINTS } from '@pocket-ledger/core';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useLedger, useLocal } from '@/lib/ledger';
import { useTheme } from './theme';
import { Icon, type IconName } from './ui';

/** Says in one line what is not on the server yet. Empty when everything is safe. */
export function SyncBar() {
  const { syncState, syncNow } = useLedger();
  const counts = useLocal('outbox', (store) => store.outboxCounts());
  const waiting = counts?.pending ?? 0;
  const blocked = counts?.blocked ?? 0;
  const tail = waiting ? ` ${waiting} cheez phone par mehfooz hai.` : '';

  if (blocked) return <Bar icon="alert-circle" text={`${blocked} cheez server ne nahi li.`} action="Dekhein" onPress={() => router.push('/settings')} bad />;
  if (syncState === 'sign-in-needed') return <Bar icon="log-in-outline" text={`Sync ke liye dobara sign in karein.${tail}`} action="Sign in" onPress={() => router.push('/login')} bad />;
  if (syncState === 'database-behind') return <Bar icon="server-outline" text={`Supabase mein wallets wali SQL file abhi nahi chali. Us ke baad sync hoga.${tail}`} action="Dobara" onPress={syncNow} bad />;
  if (syncState === 'error') return <Bar icon="cloud-offline-outline" text={`Sync mein masla aaya.${tail}`} action="Dobara" onPress={syncNow} bad />;
  if (syncState === 'offline') return <Bar icon="cloud-offline-outline" text={waiting ? `${waiting} cheez pending hai. Internet theek hote hi khud chali jayegi.` : HINTS.offline} />;
  if (waiting) return <Bar icon="cloud-upload-outline" text={`${waiting} cheez server par ja rahi hai…`} />;
  return null;
}

function Bar({ icon, text, action, onPress, bad }: { icon: IconName; text: string; action?: string; onPress?: () => void; bad?: boolean }) {
  const { c } = useTheme();
  const ink = bad ? c.out : c.wait;
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, backgroundColor: bad ? c.outTint : c.waitTint }}>
      <Icon name={icon} color={ink} size={18} />
      <Text style={{ flex: 1, fontSize: 13.5, lineHeight: 19, color: ink }}>{text}</Text>
      {action && <Pressable accessibilityRole="button" onPress={onPress} hitSlop={14}><Text style={{ color: ink, fontWeight: '700' }}>{action}</Text></Pressable>}
    </View>
  );
}
