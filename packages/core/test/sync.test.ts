import type { PGlite } from '@electric-sql/pglite';
import { beforeEach, expect, test } from 'vitest';
import { backoffMs, createSyncWorker, makeEdit, type LocalStore } from '../src/index';
import { freshServer, newPhone, pgRemote, signUp, type Net } from './helpers';

let pg: PGlite;
let user: string;
let net: Net;
let clock: number;

beforeEach(async () => {
  pg = await freshServer();
  user = await signUp(pg, 'me@test.pk');
  net = { online: true, loseNextReply: false, files: new Set() };
  clock = Date.now();
});

async function phone(owner = user) {
  const { store, db } = await newPhone(owner, () => new Date((clock += 1000)));
  const worker = createSyncWorker({ store, remote: pgRemote(pg, owner, net), readFile: async () => new ArrayBuffer(8), now: () => clock });
  return { store, db, sync: worker.sync };
}
const count = async (table: string) => Number((await pg.query<{ n: number }>(`select count(*) n from ${table}`)).rows[0]!.n);
const serverBalance = async () =>
  Number((await pg.query<{ b: string }>('select coalesce(sum(balance_delta_paisa), 0) b from ledger_entries')).rows[0]!.b);
const send = (store: LocalStore, account: string, rupees: number, type: 'sent' | 'returned' = 'sent') =>
  store.addEntry({ entry_type: type, counterparty_id: account, amount_paisa: rupees * 100, occurred_on: '2026-12-10' });

test('a full day offline reaches the server and a second phone', async () => {
  const a = await phone();
  await a.sync(); // first sign-in brings the categories
  net.online = false;
  const huzaifa = await a.store.addCounterparty({ name: 'Huzaifa' });
  const loan = await send(a.store, huzaifa.id, 100_000);
  await send(a.store, huzaifa.id, 30_000, 'returned');
  const wrong = await send(a.store, huzaifa.id, 5);
  await a.store.voidEntry(wrong.id, 'Typo');
  await a.store.updateNotes(loan.id, 'Bike ke liye');
  await a.store.attachReceipt(loan.id, { id: crypto.randomUUID(), localUri: 'file:///slip.jpg', sizeBytes: 8 });
  const fuel = (await a.store.categories()).find((c) => c.slug === 'fuel')!;
  await a.store.addEntry({ entry_type: 'expense', category_id: fuel.id, amount_paisa: 200_000, occurred_on: '2026-12-10' });
  expect(await a.store.dashboard('2026-12-25')).toEqual({ cash: -7_200_000, spent: 200_000, receivable: 7_000_000, payable: 0 });

  expect((await a.sync()).finished).toBe(false);
  expect(await count('ledger_entries')).toBe(0);

  net.online = true;
  await a.store.retryNow({ includeBlocked: false });
  expect(await a.sync()).toMatchObject({ finished: true, blocked: 0 });
  expect(await a.store.outboxCounts()).toEqual({ pending: 0, blocked: 0 });
  expect([...net.files]).toHaveLength(1);
  expect([...net.files][0]).toMatch(new RegExp(`^${user}/${loan.id}/`));

  const b = await phone();
  await b.sync();
  const [ledgerA, ledgerB] = [await a.store.accountLedger(huzaifa.id), await b.store.accountLedger(huzaifa.id)];
  expect(ledgerB).toEqual(ledgerA);
  expect(ledgerB.map((r) => r.running_balance_paisa)).toEqual([10_000_000, 7_000_000, 7_000_500, 7_000_000]);
  expect(ledgerB[0]!.notes).toBe('Bike ke liye');
  const server = await pg.query<{ id: string; b: string }>('select id, running_balance_paisa::text b from v_account_ledger order by occurred_on, recorded_at, id');
  expect(server.rows.map((r) => [r.id, Number(r.b)])).toEqual(ledgerA.map((r) => [r.id, r.running_balance_paisa]));
});

test('lost reply does not create a duplicate', async () => {
  const a = await phone();
  const acc = await a.store.addCounterparty({ name: 'Huzaifa' });
  await a.sync();
  await send(a.store, acc.id, 50_000);
  net.loseNextReply = true;
  await a.sync();
  expect((await a.store.outboxCounts()).pending).toBe(1);
  await a.store.retryNow({ includeBlocked: false });
  await a.sync();
  expect(await count('ledger_entries')).toBe(1);
  expect(await serverBalance()).toBe(5_000_000);
});

test('two phones void the same entry while offline: it is cancelled once', async () => {
  const [a, b] = [await phone(), await phone()];
  const acc = await a.store.addCounterparty({ name: 'Huzaifa' });
  const e = await send(a.store, acc.id, 100);
  await a.sync();
  await b.sync();
  await a.store.voidEntry(e.id, 'A');
  await b.store.voidEntry(e.id, 'B');
  await a.sync();
  expect(await b.sync()).toMatchObject({ blocked: 0, finished: true });
  expect(await serverBalance()).toBe(0);
  expect(await b.store.accountLedger(acc.id)).toEqual(await a.store.accountLedger(acc.id));
});

test('a memo waiting to be sent is not overwritten by a pull', async () => {
  const a = await phone();
  const acc = await a.store.addCounterparty({ name: 'Huzaifa' });
  const e = await send(a.store, acc.id, 100);
  await a.sync();
  await a.store.updateNotes(e.id, 'new memo');
  const [stale] = (await pg.query<{ row: never }>('select to_jsonb(t) as row from ledger_entries t')).rows;
  await a.store.applyPulled('ledger_entries', [stale!.row]);
  expect((await a.store.entry(e.id))!.notes).toBe('new memo');
});

test('a refused item is set aside, the rest continues, and retry works', async () => {
  const a = await phone();
  const acc = await a.store.addCounterparty({ name: 'Huzaifa' });
  await a.sync();
  await pg.query(`update user_access set status = 'suspended'`);
  await send(a.store, acc.id, 100);
  expect(await a.sync()).toMatchObject({ blocked: 1 });
  expect((await a.store.blockedOps())[0]!.last_error).toMatch(/row-level security/);
  await pg.query(`update user_access set status = 'active'`);
  await a.store.retryNow({ includeBlocked: true });
  await a.sync();
  expect(await count('ledger_entries')).toBe(1);
});

test('one user never receives another user\'s rows', async () => {
  const brother = await signUp(pg, 'brother@test.pk');
  const a = await phone();
  await a.store.addCounterparty({ name: 'Huzaifa' });
  await a.sync();
  const b = await phone(brother);
  await b.sync();
  expect(await b.store.accounts()).toEqual([]);
  expect(await b.store.categories()).toHaveLength(10);
});

test('pulls more than one page', async () => {
  const a = await phone();
  const acc = await a.store.addCounterparty({ name: 'Huzaifa' });
  await a.sync();
  await pg.query(
    `insert into ledger_entries (id, user_id, idempotency_key, entry_type, counterparty_id, amount_paisa, occurred_on, recorded_at)
     select gen_random_uuid(), $1, gen_random_uuid(), 'sent', $2, 100, '2026-12-01', now() from generate_series(1, 1203)`,
    [user, acc.id],
  );
  await a.sync();
  expect(await a.store.accountLedger(acc.id)).toHaveLength(1203);
}, 60_000);

test('an edit replaces the entry in one step, once, and reaches the phone', async () => {
  const a = await phone();
  const acc = await a.store.addCounterparty({ name: 'Huzaifa' });
  const old = await send(a.store, acc.id, 250_000);
  await a.sync();
  const web = pgRemote(pg, user, net);
  const ctx = { userId: user, newId: () => crypto.randomUUID(), now: () => new Date((clock += 1000)) };
  const input = { entry_type: 'sent' as const, amount_paisa: 20_000_000, occurred_on: old.occurred_on, counterparty_id: acc.id, notes: '2 lac' };

  const bad = makeEdit(old, input, ctx);
  await expect(web.replaceEntry(bad.voided, { ...bad.next, counterparty_id: crypto.randomUUID() })).rejects.toThrow();
  expect(await serverBalance()).toBe(25_000_000); // the void was not saved alone

  const edit = makeEdit(old, input, ctx);
  await web.replaceEntry(edit.voided, edit.next);
  await web.replaceEntry(edit.voided, edit.next);
  expect(await count('ledger_entries')).toBe(3);
  expect(await serverBalance()).toBe(20_000_000);

  const second = makeEdit(old, input, ctx); // another tab still showing the old entry
  await expect(web.replaceEntry(second.voided, second.next)).rejects.toMatchObject({ constraint: 'ledger_entries_one_reversal' });
  expect(await count('ledger_entries')).toBe(3);

  await a.sync();
  expect((await a.store.accountLedger(acc.id)).at(-1)!.running_balance_paisa).toBe(20_000_000);
});

test('an entry saved while a sync is running still goes up', async () => {
  const a = await phone();
  const acc = await a.store.addCounterparty({ name: 'Huzaifa' });
  const first = a.sync();
  await new Promise((r) => setTimeout(r, 15)); // the push is over, the pull is under way
  await send(a.store, acc.id, 100);
  await Promise.all([first, a.sync(), a.sync()]);
  expect(await count('ledger_entries')).toBe(1);
  expect(await a.store.outboxCounts()).toEqual({ pending: 0, blocked: 0 });
});

test('a write made during a failing transaction is kept', async () => {
  const a = await phone();
  const failing = a.db.transaction(async () => {
    await new Promise((r) => setTimeout(r, 20));
    throw new Error('stop');
  });
  const adding = a.store.addCounterparty({ name: 'Huzaifa' });
  await expect(failing).rejects.toThrow('stop');
  await adding;
  expect(await a.store.accounts()).toHaveLength(1);
});

test('waiting time grows and is capped', () => {
  expect([0, 1, 2, 20].map((n) => backoffMs(n, () => 0.5))).toEqual([5_000, 10_000, 20_000, 900_000]);
});
