import * as SecureStore from 'expo-secure-store';

// A login session is often larger than the 2048 bytes SecureStore is meant to
// hold per value, so it is split into numbered pieces.
const PIECE = 1800;
const count = async (key: string) => Number((await SecureStore.getItemAsync(`${key}.n`)) ?? 0);

/** Storage for supabase-js that keeps tokens in the Android Keystore, never in plain files. */
export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    const n = await count(key);
    if (!n) return null;
    const pieces = await Promise.all(Array.from({ length: n }, (_, i) => SecureStore.getItemAsync(`${key}.${i}`)));
    return pieces.some((p) => p === null) ? null : pieces.join('');
  },
  async setItem(key: string, value: string): Promise<void> {
    const before = await count(key);
    const pieces = value.match(new RegExp(`[\\s\\S]{1,${PIECE}}`, 'g')) ?? [];
    for (const [i, piece] of pieces.entries()) await SecureStore.setItemAsync(`${key}.${i}`, piece);
    await SecureStore.setItemAsync(`${key}.n`, String(pieces.length));
    for (let i = pieces.length; i < before; i++) await SecureStore.deleteItemAsync(`${key}.${i}`);
  },
  async removeItem(key: string): Promise<void> {
    const n = await count(key);
    await SecureStore.deleteItemAsync(`${key}.n`);
    for (let i = 0; i < n; i++) await SecureStore.deleteItemAsync(`${key}.${i}`);
  },
};
