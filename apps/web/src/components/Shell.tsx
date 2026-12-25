'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import { useMe } from './AuthGuard';

// Everyone sees every item. The admin page itself explains when it is not available.
const MENU = [
  ['/dashboard/', 'Dashboard'],
  ['/expenses/', 'Personal expenses'],
  ['/accounts/', 'Accounts'],
  ['/summary/', 'Monthly and yearly'],
  ['/admin/', 'Super admin'],
  ['/settings/', 'Settings'],
] as const;

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const me = useMe();
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[14rem_1fr]">
      <header className="border-b border-rule bg-paper md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:border-r md:border-b-0">
        <p className="px-4 pt-4 text-lg font-bold text-brand md:pb-4">Pocket Ledger</p>
        <nav className="flex gap-1 overflow-x-auto p-2 md:flex-col">
          {MENU.map(([href, label]) => {
            const active = path === href || (href === '/accounts/' && path === '/account/');
            return (
              <Link key={href} href={href} aria-current={active ? 'page' : undefined}
                className={`rounded-md px-3 py-2 text-sm whitespace-nowrap ${active ? 'bg-brand-tint font-semibold text-brand' : 'hover:bg-page'}`}>
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="hidden p-4 text-sm md:mt-auto md:block">
          <p className="truncate text-soft">{me.email}</p>
          <button className="btn-text -ml-1.5" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl min-w-0 p-4 md:p-8">
        {me.status === 'suspended' && (
          <p role="alert" className="panel mb-4 border-out p-3 text-sm">Your account is on hold. You can view your data but not add to it.</p>
        )}
        {children}
      </main>
    </div>
  );
}
