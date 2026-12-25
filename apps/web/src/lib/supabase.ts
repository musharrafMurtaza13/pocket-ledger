import { createRemote } from '@pocket-ledger/core';
import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error('Copy apps/web/.env.example to .env.local and fill in both values');

// This file ends up in the browser. Stop the build if someone pastes a server key.
if (key.startsWith('sb_secret_') || (key.startsWith('eyJ') && atob(key.split('.')[1] ?? '').includes('service_role'))) {
  throw new Error('This is a server key. Use the publishable key in the web portal.');
}

export const supabase = createClient(url, key, { auth: { flowType: 'pkce', detectSessionInUrl: true } });
export const remote = createRemote(supabase);
