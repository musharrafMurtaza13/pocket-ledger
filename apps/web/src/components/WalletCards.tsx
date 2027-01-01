import { formatPaisa } from '@pocket-ledger/core';
import Link from 'next/link';
import type { WalletBalance } from '@/lib/data';

const ICON = {
  bank: 'M2.5 8 10 3l7.5 5zM4.5 8v7M8.2 8v7M11.8 8v7M15.5 8v7M2.5 17h15',
  cash: 'M2 5.5h16v9H2zM10 12.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4ZM4.5 10h.01M15.5 10h.01',
};

/** One card per bank or cash account. Opens its full record. */
export function WalletCards({ wallets }: { wallets: WalletBalance[] }) {
  return (
    <ul className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {wallets.map((w) => (
        <li key={w.id}>
          <Link href={`/bank/?id=${w.id}`} className="panel flex items-center gap-3 p-4 hover:border-brand">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand">
              <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ICON[w.kind]} /></svg>
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm text-soft">{w.name}</span>
              <span className={`block text-lg font-bold tabular-nums ${w.balance_paisa < 0 ? 'text-out' : ''}`}>{formatPaisa(w.balance_paisa)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
