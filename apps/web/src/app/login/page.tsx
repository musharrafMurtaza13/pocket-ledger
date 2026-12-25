'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ThemeButton } from '@/components/ThemeButton';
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
    <main className="grid min-h-dvh md:grid-cols-[1.2fr_1fr]">
      <section className="flex flex-col justify-between gap-8 overflow-hidden bg-linear-to-br from-lead-from to-lead-to p-6 text-white md:p-12">
        <p className="text-lg font-extrabold tracking-tight">Pocket Ledger</p>
        <h1 className="max-w-md text-balance text-4xl leading-tight md:text-5xl md:leading-tight">Apna kharcha aur logon ka len-den, ek jagah.</h1>
        <LedgerPicture />
      </section>
      <section className="flex flex-col justify-center gap-4 p-6 md:p-12">
        <div className="w-full max-w-sm">
          <h2 className="text-2xl font-extrabold tracking-tight">Sign in</h2>
          <p className="mt-1 mb-5 text-soft">Apne Google account se sign in karein.</p>
          <button className="btn min-h-12 w-full text-base" onClick={signIn} disabled={busy}>Sign in with Google</button>
          {error && <p role="alert" className="mt-3 text-sm text-out">{error}</p>}
          <ThemeButton className="mt-6 -ml-3 text-soft hover:bg-paper" />
        </div>
      </section>
    </main>
  );
}

/** A ledger page: ruled lines, money in and money out. */
function LedgerPicture() {
  const rows = [[118, 46, true], [84, 62, false], [132, 38, false], [96, 54, true]] as const;
  return (
    <svg viewBox="0 0 420 210" className="hidden w-full max-w-lg self-end md:-mr-12 md:-mb-12 md:block" aria-hidden>
      <path d="M30 26h390v184H30z" fill="#000" opacity=".22" />
      <path d="M18 14h402v196H18z" fill="#f7fbf9" />
      <path d="M18 14h402v34H18z" fill="#cfe6db" />
      <path d="M36 28h92v6H36zM330 28h58v6h-58z" fill="#0a3d2e" />
      {rows.map(([memo, amount, came], i) => (
        <g key={memo} transform={`translate(0 ${68 + i * 36})`}>
          <circle cx="46" cy="4" r="10" fill={came ? '#bfe6d3' : '#f8d3c5'} />
          <path d={came ? 'M46 0v8m-3.5-3.5L46 8l3.5-3.5' : 'M46 8V0m-3.5 3.5L46 0l3.5 3.5'} fill="none" stroke={came ? '#0a6b49' : '#ab3a1c'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="70" y="1" width={memo} height="6" rx="3" fill="#8fa39a" />
          <rect x={388 - amount} y="0" width={amount} height="8" rx="4" fill={came ? '#0a6b49' : '#ab3a1c'} />
          <path d="M18 22h402" stroke="#dbe3df" />
        </g>
      ))}
    </svg>
  );
}
