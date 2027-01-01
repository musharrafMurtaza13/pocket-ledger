import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { Button, Top } from '@/components/ui';
import { useTheme } from '@/components/theme';

const KEY = 'app-lock';
const GRACE_MS = 30_000; // long enough to take a slip photo without being locked out

export const lockEnabled = async () => (await SecureStore.getItemAsync(KEY)) === 'on';

/** Asks for the fingerprint once before turning the lock on, so nobody locks themselves out. */
export async function setLock(on: boolean): Promise<boolean> {
  if (on) {
    if (!(await LocalAuthentication.isEnrolledAsync())) return false;
    if (!(await LocalAuthentication.authenticateAsync({ promptMessage: 'App lock on karein' })).success) return false;
  }
  await SecureStore.setItemAsync(KEY, on ? 'on' : 'off');
  return true;
}

/** Covers the app until the owner is confirmed. Screens underneath stay open, so a half-filled form is kept. */
export function LockGate({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  const [locked, setLocked] = useState<boolean | null>(null);
  const leftAt = useRef<number | null>(null);

  const unlock = useCallback(async () => {
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Pocket Ledger kholein' });
    if (result.success) setLocked(false);
  }, []);

  useEffect(() => {
    void lockEnabled().then((on) => {
      setLocked(on);
      if (on) void unlock();
    });
    const sub = AppState.addEventListener('change', async (state) => {
      if (state === 'background') leftAt.current = Date.now();
      if (state === 'active' && leftAt.current) {
        const away = Date.now() - leftAt.current;
        leftAt.current = null;
        if (away > GRACE_MS && (await lockEnabled())) {
          setLocked(true);
          void unlock();
        }
      }
    });
    return () => sub.remove();
  }, [unlock]);

  return (
    <View style={{ flex: 1 }}>
      {locked !== null && children}
      {locked && (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: c.page, justifyContent: 'center', padding: 24, gap: 16 }]}>
          <Top title="Pocket Ledger band hai" />
          <Button icon="finger-print" label="Kholein" onPress={() => void unlock()} />
        </View>
      )}
    </View>
  );
}
