import { NavigationBar } from 'expo-navigation-bar';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, type ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { ThemeProvider, useTheme } from '@/components/theme';
import { Page, Problem, Top } from '@/components/ui';
import { LedgerProvider, UserProvider, useUser } from '@/lib/ledger';
import { LockGate } from '@/lib/lock';

function Loading() {
  const { c } = useTheme();
  return <View style={{ flex: 1, justifyContent: 'center', backgroundColor: c.page }}><ActivityIndicator color={c.brand} /></View>;
}

export default function RootLayout() {
  return (
    <ThemeProvider>
      <UserProvider><Screens /></UserProvider>
    </ThemeProvider>
  );
}

/**
 * Auth guard: without a user the ledger screens do not exist, so no link can open them.
 * Nothing here waits for the internet. The user and the ledger both come from the phone.
 */
function Screens() {
  const user = useUser();
  const { c } = useTheme();
  useEffect(() => void SystemUI.setBackgroundColorAsync(c.page), [c.page]);

  const stack = (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.page }, animation: 'slide_from_right', animationDuration: 220 }}>
      <Stack.Protected guard={Boolean(user)}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="add" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="edit/[id]" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="account/[id]" />
        <Stack.Screen name="bank/[id]" />
        <Stack.Screen name="add-bank" />
        <Stack.Screen name="statement/[id]" />
        <Stack.Screen name="entry/[id]" />
        <Stack.Screen name="settings" />
      </Stack.Protected>
      <Stack.Screen name="login" options={{ animation: 'fade' }} />
    </Stack>
  );
  const failed = (message: string): ReactNode => <Page><Top title="Ledger nahi khula" /><Problem>{message}</Problem></Page>;
  return (
    <>
      <StatusBar style={c.dark || user === null ? 'light' : 'dark'} />
      <NavigationBar style={c.dark || user === null ? 'light' : 'dark'} />
      {user === undefined ? <Loading /> : !user ? stack : (
        <LockGate>
          <LedgerProvider key={user.id} user={user} loading={<Loading />} failed={failed}>{stack}</LedgerProvider>
        </LockGate>
      )}
    </>
  );
}
