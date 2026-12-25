import { createSqlDb, migrateLocalDb, type SqlDb } from '@pocket-ledger/core';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { openDatabaseAsync } from 'expo-sqlite';

/**
 * One encrypted file per user, so a shared phone never mixes two people's
 * ledgers. The key is random and lives only in the Android Keystore.
 */
export async function openLedger(userId: string): Promise<SqlDb> {
  const keyName = `db-key.${userId}`;
  let key = await SecureStore.getItemAsync(keyName);
  if (!key) {
    key = [...Crypto.getRandomBytes(32)].map((b) => b.toString(16).padStart(2, '0')).join('');
    await SecureStore.setItemAsync(keyName, key);
  }
  const conn = await openDatabaseAsync(`ledger-${userId}.db`);
  await conn.execAsync(`pragma key = "x'${key}'"`); // must come before anything else
  await conn.execAsync('pragma journal_mode = wal');

  const db = createSqlDb({
    exec: (sql) => conn.execAsync(sql),
    run: async (sql, params) => void (await conn.runAsync(sql, params)),
    all: (sql, params) => conn.getAllAsync(sql, params),
  });
  await migrateLocalDb(db);
  return db;
}
