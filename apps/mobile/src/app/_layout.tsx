import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { color } from '@/components/theme';
import { Page, Problem, Title } from '@/components/ui';
import { LedgerProvider, UserProvider, useUser } from '@/lib/ledger';
import { LockGate } from '@/lib/lock';

const Loading = () => <View style={{ flex: 1, justifyContent: 'center', backgroundColor: color.page }}><ActivityIndicator color={color.brand} /></View>;

export default function RootLayout() {
  return (
    <UserProvider>
      <StatusBar style="dark" />
      <Screens />
    </UserProvider>
  );
}

/** Auth guard: without a user the ledger screens do not exist, so no link can open them. */
function Screens() {
  const user = useUser();
  if (user === undefined) return <Loading />;
  const stack = (
    <Stack screenOptions={{ headerTintColor: color.brand, headerTitleStyle: { color: color.ink }, contentStyle: { backgroundColor: color.page } }}>
      <Stack.Protected guard={user !== null}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="add" options={{ title: 'New entry', presentation: 'modal' }} />
        <Stack.Screen name="account/[id]" options={{ title: 'Account' }} />
        <Stack.Screen name="statement/[id]" options={{ title: 'Statement' }} />
        <Stack.Screen name="entry/[id]" options={{ title: 'Entry' }} />
      </Stack.Protected>
      <Stack.Screen name="login" options={{ headerShown: false }} />
    </Stack>
  );
  if (!user) return stack;
  const failed = (message: string): ReactNode => (
    <Page><Title>Ledger could not be opened</Title><Problem>{message}</Problem></Page>
  );
  return (
    <LockGate>
      <LedgerProvider key={user.id} user={user} loading={<Loading />} failed={failed}>{stack}</LedgerProvider>
    </LockGate>
  );
}
