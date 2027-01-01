import { createSyncWorker, LocalStore } from '@pocket-ledger/core';
import NetInfo from '@react-native-community/netinfo';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import * as Crypto from 'expo-crypto';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, AppState } from 'react-native';
import { openLedger } from './localDb';
import { readFile } from './receipts';
import { remote, SESSION_KEY, supabase } from './supabase';
import { secureStorage } from './secureStorage';

export interface User {
  id: string;
  email: string;
  name: string;
}
export type SyncState = 'idle' | 'syncing' | 'offline' | 'sign-in-needed' | 'database-behind' | 'error';

interface Ledger {
  user: User;
  store: LocalStore;
  /** Goes up after every change, so screens know to read again. */
  version: number;
  /** Call after a local write: refreshes screens and starts a sync. */
  changed: () => void;
  syncNow: () => void;
  syncState: SyncState;
}

const USER_KEY = 'last-user';
const UserContext = createContext<{ user: User | null | undefined; signOut: () => Promise<void> }>({ user: undefined, signOut: async () => {} });
const LedgerContext = createContext<Ledger | null>(null);

/** undefined while loading, null when signed out. */
export const useUser = () => useContext(UserContext).user;
export const useSignOut = () => useContext(UserContext).signOut;

export function useLedger(): Ledger {
  const ledger = useContext(LedgerContext);
  if (!ledger) throw new Error('useLedger needs LedgerProvider above it');
  return ledger;
}

/**
 * Remembers who is signed in apart from the login token. The token expires
 * after an hour and cannot be renewed without internet, but the owner must
 * still be able to open the app and add entries. Only the Sign out button
 * forgets the user: a login the server ended just asks to sign in again.
 */
export function UserProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);

  useEffect(() => {
    void secureStorage.getItem(USER_KEY).then((text) => setUser((now) => now ?? (text ? (JSON.parse(text) as User) : null)));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        const { id, email = '', user_metadata } = session.user;
        const next = { id, email, name: String(user_metadata.full_name ?? email) };
        void secureStorage.setItem(USER_KEY, JSON.stringify(next));
        setUser((old) => (old?.id === id ? old : next));
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const signOut = useCallback(async () => {
    await secureStorage.removeItem(USER_KEY);
    setUser(null);
    // Without internet the server cannot be told, so the saved login is removed here as well.
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    await secureStorage.removeItem(SESSION_KEY);
  }, []);

  return <UserContext value={{ user, signOut }}>{children}</UserContext>;
}

export function LedgerProvider({ user, loading, failed, children }: {
  user: User; loading: ReactNode; failed: (message: string) => ReactNode; children: ReactNode;
}) {
  const [store, setStore] = useState<LocalStore | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const worker = useRef<ReturnType<typeof createSyncWorker> | null>(null);

  useEffect(() => {
    let current = true;
    openLedger(user.id).then(
      (db) => {
        if (!current) return;
        const next = new LocalStore(db, { userId: user.id, newId: Crypto.randomUUID, now: () => new Date() });
        worker.current = createSyncWorker({ store: next, remote, readFile });
        setStore(next);
      },
      (e: Error) => current && setError(e.message),
    );
    return () => {
      current = false;
    };
  }, [user.id]);

  const syncNow = useCallback(async () => {
    if (!worker.current) return;
    if (!(await NetInfo.fetch()).isConnected) return setSyncState('offline');
    setSyncState('syncing');
    try {
      const { data, error } = await supabase.auth.getSession(); // renews an expired token when it can
      if (error && isAuthRetryableFetchError(error)) return setSyncState('offline');
      if (data.session?.user.id !== user.id) return setSyncState('sign-in-needed');
      const result = await worker.current.sync();
      setSyncState(result.finished ? 'idle' : result.serverBehind ? 'database-behind' : 'offline');
      if (result.dropped) Alert.alert('Ek tabdeeli nahi lagi', 'Yeh entry web ya doosre phone par pehle hi badal ya void ho chuki thi. Wahan wali entry rakhi gayi hai, ek dafa dekh lein.');
      if (result.received || result.sent || result.blocked) setVersion((v) => v + 1);
    } catch {
      setSyncState('error');
    }
  }, [user.id]);

  // Sync on start, when signal returns, and when the app comes back to the front.
  useEffect(() => {
    if (!store) return;
    const freshStart = () => void store.retryNow({ includeBlocked: false }).then(syncNow);
    const stopNet = NetInfo.addEventListener((s) => (s.isConnected ? freshStart() : setSyncState('offline')));
    const { data: auth } = supabase.auth.onAuthStateChange((event) => void (event === 'SIGNED_IN' && setTimeout(freshStart)));
    const app = AppState.addEventListener('change', (s) => s === 'active' && freshStart());
    return () => {
      stopNet();
      app.remove();
      auth.subscription.unsubscribe();
    };
  }, [store, syncNow]);

  // Weak signal: try again while the app is open. The worker keeps its own waiting times.
  useEffect(() => {
    if (syncState === 'idle' || syncState === 'syncing' || syncState === 'sign-in-needed') return;
    const timer = setInterval(() => void syncNow(), 30_000);
    return () => clearInterval(timer);
  }, [syncState, syncNow]);

  const changed = useCallback(() => {
    setVersion((v) => v + 1);
    void syncNow();
  }, [syncNow]);

  if (error) return failed(error);
  if (!store) return loading;
  return (
    <LedgerContext value={{ user, store, version, changed, syncNow: () => void store.retryNow({ includeBlocked: true }).then(syncNow), syncState }}>
      {children}
    </LedgerContext>
  );
}

/** Reads from the phone's database and reads again after every change. */
export function useLocal<T>(key: string, read: (store: LocalStore) => Promise<T>): T | null {
  const { store, version } = useLedger();
  const [state, setState] = useState<{ key: string; data: T } | null>(null);
  useEffect(() => {
    let current = true;
    void read(store).then((data) => current && setState({ key, data }));
    return () => {
      current = false;
    };
    // `key` stands for everything `read` depends on.
  }, [store, version, key]);
  return state?.key === key ? state.data : null;
}
