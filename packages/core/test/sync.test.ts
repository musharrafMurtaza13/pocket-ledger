import type { PGlite } from '@electric-sql/pglite';
import { beforeEach, expect, test } from 'vitest';
import { backoffMs, createSyncWorker, makeEdit, makeEntry, ServerBehindError, type LocalStore, type Wallet } from '../src/index';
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
  await expect(web.insertEntries([bad.voided, { ...bad.next, counterparty_id: crypto.randomUUID() }])).rejects.toThrow();
  expect(await serverBalance()).toBe(25_000_000); // the void was not saved alone

  const edit = makeEdit(old, input, ctx);
  await web.insertEntries([edit.voided, edit.next]);
  await web.insertEntries([edit.voided, edit.next]);
  expect(await count('ledger_entries')).toBe(3);
  expect(await serverBalance()).toBe(20_000_000);

  const second = makeEdit(old, input, ctx); // another tab still showing the old entry
  await expect(web.insertEntries([second.voided, second.next])).rejects.toMatchObject({ constraint: 'ledger_entries_one_reversal' });
  expect(await count('ledger_entries')).toBe(3);

  await a.sync();
  expect((await a.store.accountLedger(acc.id)).at(-1)!.running_balance_paisa).toBe(20_000_000);
});

test('banks: split payment, transfer, edit, and a void from a phone that knows no banks', async () => {
  const a = await phone();
  const acc = await a.store.addCounterparty({ name: 'Huzaifa' });
  await a.sync();
  const web = pgRemote(pg, user, net);
  const ctx = { userId: user, newId: () => crypto.randomUUID(), now: () => new Date((clock += 1000)) };
  const [meezan, habib, cash] = ['Meezan', 'Bank AL Habib', 'Cash'].map((name) => ({
    id: crypto.randomUUID(), user_id: user, name, kind: name === 'Cash' ? ('cash' as const) : ('bank' as const),
    opening_paisa: name === 'Cash' ? 0 : 30_000_000, opening_on: '2026-12-01', is_archived: false,
  })) as [Wallet, Wallet, Wallet];
  await web.insertWallets([meezan, habib, cash]);
  await web.insertWallets([meezan, habib, cash]); // sent again after a lost reply
  const held = async () =>
    Object.fromEntries((await pg.query<{ name: string; b: number }>('select name, balance_paisa::int as b from v_wallet_balances')).rows.map((r) => [r.name, r.b]));

  const base = { entry_type: 'sent' as const, occurred_on: '2026-12-10', counterparty_id: acc.id };
  const split = [makeEntry({ ...base, amount_paisa: 5_000_000, wallet_id: meezan.id }, ctx), makeEntry({ ...base, amount_paisa: 20_000_000, wallet_id: habib.id }, ctx)];
  await expect(web.insertEntries([split[0]!, { ...split[1]!, wallet_id: crypto.randomUUID() }])).rejects.toThrow();
  expect(await held()).toEqual({ Meezan: 30_000_000, 'Bank AL Habib': 30_000_000, Cash: 0 }); // not half a payment
  await web.insertEntries(split);
  await web.insertEntries(split);
  expect(await held()).toEqual({ Meezan: 25_000_000, 'Bank AL Habib': 10_000_000, Cash: 0 });

  await web.insertEntry(makeEntry({ entry_type: 'transfer', occurred_on: '2026-12-11', amount_paisa: 1_000_000, wallet_id: habib.id, to_wallet_id: cash.id }, ctx));
  expect(await held()).toEqual({ Meezan: 25_000_000, 'Bank AL Habib': 9_000_000, Cash: 1_000_000 });
  expect(await serverBalance()).toBe(25_000_000);

  const moved = makeEdit(split[0]!, { ...base, amount_paisa: 5_000_000, wallet_id: habib.id }, ctx);
  await web.insertEntries([moved.voided, moved.next]);
  expect(await held()).toEqual({ Meezan: 30_000_000, 'Bank AL Habib': 4_000_000, Cash: 1_000_000 });

  await a.sync();
  expect((await a.store.dashboard('2026-12-25')).cash).toBe(-25_000_000); // the transfer is not spending
  await a.store.voidEntry(split[1]!.id, null);
  await a.sync();
  expect(await held()).toEqual({ Meezan: 30_000_000, 'Bank AL Habib': 24_000_000, Cash: 1_000_000 });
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

test('the phone does banks itself, offline: split, transfer, edit with slips', async () => {
  const a = await phone();
  const acc = await a.store.addCounterparty({ name: 'Huzaifa' });
  await a.sync();
  const web = pgRemote(pg, user, net);
  const banks = ['Meezan', 'Habib', 'Cash'].map((name) => ({
    id: crypto.randomUUID(), user_id: user, name, kind: 'bank' as const, opening_paisa: 30_000_000, opening_on: '2026-12-01', is_archived: false,
  })) as [Wallet, Wallet, Wallet];
  await web.insertWallets(banks);
  await a.store.saveWallets(banks); // shown at once, before the next pull
  const [meezan, habib, cash] = banks;
  const local = async () => Object.fromEntries((await a.store.wallets()).map((w) => [w.name, w.balance_paisa / 100]));
  const server = async () =>
    Object.fromEntries((await pg.query<{ name: string; b: number }>('select name, balance_paisa::int / 100 as b from v_wallet_balances')).rows.map((r) => [r.name, r.b]));

  net.online = false;
  const base = { entry_type: 'sent' as const, occurred_on: '2026-12-10', counterparty_id: acc.id };
  const slip = () => ({ id: crypto.randomUUID(), localUri: 'file:///s.jpg', sizeBytes: 8 });
  const [first, second] = await a.store.addEntries([
    { input: { ...base, amount_paisa: 5_000_000, wallet_id: meezan.id }, slip: slip() },
    { input: { ...base, amount_paisa: 20_000_000, wallet_id: habib.id } },
  ]);
  await a.store.addEntry({ entry_type: 'transfer', occurred_on: '2026-12-11', amount_paisa: 1_000_000, wallet_id: habib.id, to_wallet_id: cash.id });
  const fixed = await a.store.editEntry(first!.id, { ...base, amount_paisa: 6_000_000, wallet_id: meezan.id });
  await expect(a.store.editEntry(first!.id, { ...base, amount_paisa: 1 })).rejects.toThrow('already voided');
  const expected = { Meezan: 240_000, Habib: 90_000, Cash: 310_000 };
  expect(await local()).toEqual(expected);
  expect(await a.store.entry(fixed.id)).toMatchObject({ is_pending: 1, is_blocked: 0, wallet_name: 'Meezan', receipt_count: 1 });
  expect((await a.store.walletLedger(habib.id)).map((r) => r.running_balance_paisa)).toEqual([10_000_000, 9_000_000]);
  expect((await a.store.recentEntries(10)).map((r) => r.id)).not.toContain(first!.id);

  net.online = true;
  net.loseNextReply = true;
  await a.sync();
  await a.store.retryNow({ includeBlocked: false });
  expect(await a.sync()).toMatchObject({ finished: true, blocked: 0, dropped: 0 });
  expect(await a.store.outboxCounts()).toEqual({ pending: 0, blocked: 0 });
  expect(await count('ledger_entries')).toBe(5);
  expect(await count('receipts')).toBe(2);
  expect(await server()).toEqual(expected);

  const b = await phone();
  await b.sync();
  expect(await b.store.walletLedger(meezan.id)).toEqual(await a.store.walletLedger(meezan.id));
  expect((await b.store.wallets()).map((w) => w.balance_paisa).sort()).toEqual((await a.store.wallets()).map((w) => w.balance_paisa).sort());

  // The same entry is edited here and on the web: the web's edit stays, and the amount is not counted twice.
  const edit = makeEdit(second!, { ...base, amount_paisa: 19_000_000, wallet_id: habib.id }, { userId: user, newId: () => crypto.randomUUID(), now: () => new Date() });
  await web.insertEntries([edit.voided, edit.next]);
  const mine = await a.store.editEntry(second!.id, { ...base, amount_paisa: 18_000_000, wallet_id: habib.id });
  await a.store.updateNotes(mine.id, 'x');
  expect(await a.sync()).toMatchObject({ dropped: 1, blocked: 0, finished: true });
  expect(await server()).toEqual({ ...expected, Habib: 100_000 });
  expect(await local()).toEqual({ ...expected, Habib: 100_000 });
});

test('a refused split waits as one item and can be given up', async () => {
  const a = await phone();
  const acc = await a.store.addCounterparty({ name: 'Huzaifa' });
  await a.sync();
  const bank = (name: string): Wallet => ({ id: crypto.randomUUID(), user_id: user, name, kind: 'bank', opening_paisa: 0, opening_on: '2026-12-01', is_archived: false });
  const [known, unknown] = [bank('Meezan'), bank('Only here')];
  await pgRemote(pg, user, net).insertWallets([known]);
  await a.store.saveWallets([known, unknown]);
  const base = { entry_type: 'sent' as const, occurred_on: '2026-12-10', counterparty_id: acc.id, amount_paisa: 100 };
  const rows = await a.store.addEntries([{ input: { ...base, wallet_id: known.id } }, { input: { ...base, wallet_id: unknown.id } }]);
  await a.store.voidEntry(rows[0]!.id, null);
  expect(await a.sync()).toMatchObject({ blocked: 2 }); // the split, and the void that needs it
  expect(await count('ledger_entries')).toBe(0);
  expect((await a.store.entry(rows[1]!.id))!.is_blocked).toBe(1);
  await a.store.discardOp((await a.store.blockedOps())[0]!);
  expect(await a.store.outboxCounts()).toEqual({ pending: 0, blocked: 0 });
  expect(await a.store.accountLedger(acc.id)).toEqual([]);
});

test('with the newest SQL file missing, nothing is lost or refused', async () => {
  pg = await freshServer('20261229000005');
  user = await signUp(pg, 'old@test.pk');
  const old = pgRemote(pg, user, net);
  const { store } = await newPhone(user);
  const behind = (e: unknown) => { throw /column|relation/.test((e as Error).message) ? new ServerBehindError((e as Error).message) : e; };
  const worker = createSyncWorker({
    store, readFile: async () => new ArrayBuffer(8),
    remote: { ...old, insertEntries: (r) => old.insertEntries(r).catch(behind), pull: (t, c, n) => old.pull(t, c, n).catch(behind) },
  });
  const acc = await store.addCounterparty({ name: 'Huzaifa' });
  await send(store, acc.id, 100);
  expect(await worker.sync()).toMatchObject({ serverBehind: true, finished: false, blocked: 0 });
  expect(await store.outboxCounts()).toEqual({ pending: 1, blocked: 0 });
});
