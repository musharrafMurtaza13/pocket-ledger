'use client';
import { formatDay, type Wallet } from '@pocket-ledger/core';

/** Banks and cash that can take an entry on this day: already being tracked by then, and not hidden unless in `keep`. */
export const walletsOn = <T extends Wallet>(wallets: T[], day: string, keep: (string | null | undefined)[] = []): T[] =>
  wallets.filter((w) => w.opening_on <= day && (!w.is_archived || keep.includes(w.id)));

/** Why there is nothing to choose, for an entry from before the first opening balance. */
export function BeforeTracking({ wallets }: { wallets: Wallet[] }) {
  const first = wallets.filter((w) => !w.is_archived).map((w) => w.opening_on).sort()[0];
  if (!first) return null;
  return <p className="text-xs text-soft">Bank ka hisaab {formatDay(first)} se shuru hai, is liye is purani tareekh par bank chunne ki zaroorat nahi.</p>;
}

/** `blank` is the text of an empty first choice. Without it an account must be chosen. */
export function WalletSelect({ label, value, onChange, options, blank }: {
  label: string; value: string; onChange: (id: string) => void; options: Wallet[]; blank?: string;
}) {
  return (
    <label className="text-sm font-medium">{label}
      <select className="field mt-1 font-normal" required={blank === undefined} value={value} onChange={(e) => onChange(e.target.value)}>
        {(blank !== undefined || !value) && <option value="">{blank ?? 'Chunein…'}</option>}
        {options.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
      </select>
    </label>
  );
}

// The account used last is offered first next time. Only a convenience, so a blocked storage is fine.
const key = (userId: string) => `last-wallet:${userId}`;
export function lastWallet(userId: string): string | null {
  try {
    return localStorage.getItem(key(userId));
  } catch {
    return null;
  }
}
export function rememberWallet(userId: string, walletId: string) {
  try {
    localStorage.setItem(key(userId), walletId);
  } catch {
    // Not remembered, nothing else changes.
  }
}
