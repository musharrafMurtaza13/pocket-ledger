import { PermanentError, ServerBehindError, TransientError, type LocalStore, type Wallet } from '@pocket-ledger/core';
import { remote } from './supabase';

/**
 * Banks are set up rarely and two devices must not each make their own
 * "Meezan", so this goes to the server first and is then kept on the phone.
 */
async function online(work: Promise<void>): Promise<void> {
  try {
    await work;
  } catch (e) {
    if (e instanceof ServerBehindError) throw new Error('Supabase mein wallets wali SQL file abhi nahi chali. Pehle woh chalayein.');
    if (e instanceof TransientError) throw new Error('Internet nahi mila. Bank save karne ke liye internet chahiye, thori der baad dobara dabayein.');
    if (e instanceof PermanentError && (e.constraint === 'wallets_name_idx')) throw new Error('Is naam ka account pehle se hai. Doosra naam likhein, ya sync hone dein.');
    throw e;
  }
}
export async function addWallets(store: LocalStore, rows: Wallet[]): Promise<void> {
  await online(remote.insertWallets(rows));
  await store.saveWallets(rows);
}
export async function updateWallet(store: LocalStore, wallet: Wallet): Promise<void> {
  const row = { ...wallet, name: wallet.name.trim() };
  await online(remote.updateWallet(row));
  await store.saveWallets([row]);
}
