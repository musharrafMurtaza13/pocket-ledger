import type { Wallet } from '@pocket-ledger/core';
import { Choices, type IconName } from './ui';

export const WALLET_ICON: Record<Wallet['kind'], IconName> = { bank: 'business-outline', cash: 'cash-outline' };

/** Banks and cash that can take an entry on this day: already being tracked by then, and not hidden unless in `keep`. */
export const walletsOn = <T extends Wallet>(wallets: T[], day: string, keep: (string | null | undefined)[] = []): T[] =>
  wallets.filter((w) => w.opening_on <= day && (!w.is_archived || keep.includes(w.id)));

export const WalletChoice = ({ label, value, onChange, options }: { label: string; value: string | null; onChange: (id: string) => void; options: Wallet[] }) =>
  <Choices label={label} value={value} onChange={onChange} options={options.map((w) => [w.id, w.name] as const)} />;
