'use client';
import type { Session } from '@supabase/supabase-js';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase';

interface Me {
  userId: string;
  email: string;
  name: string;
  role: 'user' | 'super_admin';
  status: 'active' | 'suspended';
}
const MeContext = createContext<Me | null>(null);

export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error('useMe needs AuthGuard above it');
  return me;
}

/**
 * Keeps signed-out visitors on the login page. This is for convenience only:
 * the data itself is protected by row level security in the database.
 */
export function AuthGuard({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    if (session === null) {
      setMe(null);
      router.replace('/login/');
    }
    if (!userId) return;
    let current = true;
    Promise.all([
      supabase.from('profiles').select('email, display_name').eq('user_id', userId).single(),
      supabase.from('user_access').select('role, status').eq('user_id', userId).single(),
    ]).then(([profile, access]) => {
      if (!current) return;
      if (profile.error || access.error) return setError((profile.error ?? access.error)!.message);
      setMe({
        userId,
        email: profile.data.email,
        name: profile.data.display_name ?? profile.data.email,
        role: access.data.role,
        status: access.data.status,
      });
    });
    return () => {
      current = false;
    };
    // Only a different user matters here, not every token refresh.
  }, [userId, session === null, router]);

  if (error) return <p role="alert" className="p-6 text-out">Could not load your profile: {error}</p>;
  if (!me || me.userId !== userId) return <p className="p-6 text-soft">Loading…</p>;
  return <MeContext value={me}>{children}</MeContext>;
}
