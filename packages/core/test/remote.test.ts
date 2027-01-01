import { createClient } from '@supabase/supabase-js';
import { expect, test } from 'vitest';
import { createRemote, makeEntry, PermanentError, ServerBehindError, TransientError } from '../src/index';

/** Real supabase-js client with the network replaced, to check what goes over the wire. */
function client(reply: () => Response | Promise<Response>) {
  const calls: { url: URL; method: string; headers: Headers; body: unknown }[] = [];
  const supabase = createClient('https://demo.supabase.co', 'sb_publishable_test', {
    auth: { persistSession: false },
    global: {
      fetch: async (input, init) => {
        calls.push({ url: new URL(String(input)), method: init?.method ?? 'GET', headers: new Headers(init?.headers), body: init?.body });
        return reply();
      },
    },
  });
  return { remote: createRemote(supabase), calls };
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const entry = makeEntry(
  { entry_type: 'sent', amount_paisa: 100, occurred_on: '2026-12-01', counterparty_id: 'c' },
  { userId: 'u', newId: () => crypto.randomUUID(), now: () => new Date() },
);
const receipt = { id: 'r', user_id: 'u', entry_id: 'e', storage_path: 'u/e/r.jpg', size_bytes: 3 };

test('entry insert ignores duplicates by idempotency key', async () => {
  const { remote, calls } = client(() => new Response(null, { status: 201 }));
  await remote.insertEntry(entry);
  expect(calls[0]!.url.searchParams.get('on_conflict')).toBe('user_id,idempotency_key');
  expect(calls[0]!.headers.get('prefer')).toContain('resolution=ignore-duplicates');
});

test('an edit sends both rows in one request', async () => {
  const { remote, calls } = client(() => new Response(null, { status: 201 }));
  await remote.insertEntries([entry, { ...entry, id: 'second' }]);
  expect(calls).toHaveLength(1);
  expect(JSON.parse(String(calls[0]!.body))).toHaveLength(2);
});

test('errors are sorted into retry and do not retry', async () => {
  await expect(client(() => json(503, { message: 'busy' })).remote.insertEntry(entry)).rejects.toBeInstanceOf(TransientError);
  await expect(client(() => json(401, { message: 'JWT expired' })).remote.insertEntry(entry)).rejects.toBeInstanceOf(TransientError);
  await expect(client(() => Promise.reject(new TypeError('Network request failed'))).remote.insertEntry(entry)).rejects.toBeInstanceOf(TransientError);
  const refused = await client(() =>
    json(409, { code: '23505', message: 'duplicate key value violates unique constraint "ledger_entries_one_reversal"' }),
  ).remote.insertEntry(entry).catch((e) => e);
  expect(refused).toBeInstanceOf(PermanentError);
  expect(refused.constraint).toBe('ledger_entries_one_reversal');
});

test('a photo that is already uploaded still gets its row', async () => {
  let n = 0;
  const { remote, calls } = client(() =>
    n++ === 0 ? json(400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' }) : new Response(null, { status: 201 }),
  );
  await remote.uploadReceipt(receipt, new ArrayBuffer(3));
  expect(calls.map((c) => c.url.pathname)).toEqual(['/storage/v1/object/receipts/u/e/r.jpg', '/rest/v1/receipts']);
});

test('upload without signal is retried later', async () => {
  const { remote } = client(() => Promise.reject(new TypeError('Network request failed')));
  await expect(remote.uploadReceipt(receipt, new ArrayBuffer(3))).rejects.toBeInstanceOf(TransientError);
});

test('paging filter', async () => {
  const { remote, calls } = client(() => json(200, []));
  await remote.pull('ledger_entries', { updated_at: '2026-12-01T00:00:00.123456+00:00', id: 'abc' }, 500);
  expect(calls[0]!.url.searchParams.get('or')).toBe(
    '(updated_at.gt."2026-12-01T00:00:00.123456+00:00",and(updated_at.eq."2026-12-01T00:00:00.123456+00:00",id.gt.abc))',
  );
});

test('a database without the newest SQL file means wait, not refuse', async () => {
  const error = await client(() => json(400, { code: 'PGRST204', message: "Could not find the 'wallet_id' column" })).remote.insertEntries([entry]).catch((e) => e);
  expect(error).toBeInstanceOf(ServerBehindError);
  expect(error).toBeInstanceOf(TransientError);
});
