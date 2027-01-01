import { createRemote } from '@pocket-ledger/core';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';
import { fetchWithLimit } from './net';
import { secureStorage } from './secureStorage';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error('Copy apps/mobile/.env.example to .env and fill in both values');
if (key.startsWith('sb_secret_') || (key.startsWith('eyJ') && atob(key.split('.')[1] ?? '').includes('service_role'))) {
  throw new Error('This is a server key. Use the publishable key in the app.');
}

export const SESSION_KEY = 'session';
export const supabase = createClient(url, key, {
  global: { fetch: fetchWithLimit },
  auth: {
    storageKey: SESSION_KEY, storage: secureStorage, flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false,
  },
});
export const remote = createRemote(supabase);

// Refresh tokens only while the app is on screen.
AppState.addEventListener('change', (state) => {
  if (state === 'active') void supabase.auth.startAutoRefresh();
  else void supabase.auth.stopAutoRefresh();
});
