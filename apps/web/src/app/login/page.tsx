'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

/** Google sends the user back here. supabase-js swaps the one-time code for a session by itself. */
export default function Login() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('error')) {
      setError('Sign in did not work. If you are new here, ask the owner to add your Google email first.');
    }
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) router.replace('/dashboard/');
    });
    return () => data.subscription.unsubscribe();
  }, [router]);

  async function signIn() {
    setBusy(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/login/`, queryParams: { prompt: 'select_account' } },
    });
    if (error) {
      setError(error.message);
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-6">
      <h1 className="text-3xl font-bold text-brand">Pocket Ledger</h1>
      <p className="text-soft">Apna kharcha aur logon ka len-den ek jagah likhein. Google account se sign in karein.</p>
      <button className="btn min-h-12 text-base" onClick={signIn} disabled={busy}>Sign in with Google</button>
      {error && <p role="alert" className="text-sm text-out">{error}</p>}
    </main>
  );
}
