'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import { useMe } from './AuthGuard';
import { ThemeButton } from './ThemeButton';

// Everyone sees every item. The admin page itself explains when it is not available.
const MENU = [
  ['/dashboard/', 'Dashboard', 'M3 3h6v7H3zM11 3h6v4h-6zM11 9h6v8h-6zM3 12h6v5H3z'],
  ['/banks/', 'Banks and cash', 'M2.5 8 10 3l7.5 5zM4.5 8v7M8.2 8v7M11.8 8v7M15.5 8v7M2.5 17h15'],
  ['/expenses/', 'Personal expenses', 'M4 2.5h12v15l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5zM7 7h6M7 10.5h6'],
  ['/accounts/', 'Accounts', 'M7.5 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2 17c0-3 2.5-5 5.5-5s5.5 2 5.5 5M13 3.3a3 3 0 0 1 0 5.4M15 12.5c1.9.7 3 2.3 3 4.5'],
  ['/summary/', 'Monthly and yearly', 'M3 17h14M5 14V9M10 14V4M15 14v-3'],
  ['/admin/', 'Super admin', 'M10 2l6.5 2.5V9c0 4.2-2.6 7.2-6.5 9-3.9-1.8-6.5-4.8-6.5-9V4.5zM7.3 9.8l2 2 3.5-3.8'],
  ['/settings/', 'Settings', 'M3 6h7M14 6h3M12 4v4M3 14h3M10 14h7M8 12v4'],
] as const;

/** The page for one account keeps its list marked in the menu. */
const PARENT: Record<string, string> = { '/accounts/': '/account/', '/banks/': '/bank/' };

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const me = useMe();
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <header className="bg-side text-side-ink md:sticky md:top-0 md:flex md:h-dvh md:flex-col">
        <div className="flex items-center justify-between pt-3 pr-2 pl-4 md:px-5 md:pt-6 md:pb-5">
          <p className="text-lg font-extrabold tracking-tight md:text-xl">Pocket Ledger</p>
          <ThemeButton className="text-side-soft hover:bg-side-active hover:text-side-ink md:hidden" />
        </div>
        <nav className="flex gap-1 overflow-x-auto p-2 md:flex-col md:px-3">
          {MENU.map(([href, label, icon]) => {
            const active = path === href || path === PARENT[href];
            return (
              <Link key={href} href={href} aria-current={active ? 'page' : undefined}
                className={`flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm whitespace-nowrap outline-side-ink ${active ? 'bg-side-active font-semibold' : 'text-side-soft hover:bg-side-active/60 hover:text-side-ink'}`}>
                <svg viewBox="0 0 20 20" className="size-4.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={icon} /></svg>
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="hidden p-3 text-sm md:mt-auto md:block">
          <ThemeButton className="w-full text-side-soft outline-side-ink hover:bg-side-active hover:text-side-ink" />
          <div className="mt-2 border-t border-side-active px-3 pt-3">
            <p className="truncate text-side-soft">{me.email}</p>
            <button className="mt-1 cursor-pointer rounded py-1 font-semibold underline-offset-2 outline-side-ink hover:underline" onClick={() => supabase.auth.signOut()}>Sign out</button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl min-w-0 p-4 md:p-8">
        {me.status === 'suspended' && (
          <p role="alert" className="panel mb-4 border-out p-3 text-sm">Your account is on hold. You can view your data but not add to it.</p>
        )}
        {children}
      </main>
    </div>
  );
}
