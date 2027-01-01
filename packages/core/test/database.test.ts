import { expect, test } from 'vitest';
import { freshServer, signUp, sql } from './helpers';

// Runs supabase/tests/01_rules_test.sql, which raises an error on the first failed rule.
test('row level security and accounting rules', async () => {
  const pg = await freshServer();
  let script = sql('tests/01_rules_test.sql');
  for (const [, name, value] of script.matchAll(/^\\set (\w+) '''(.+)'''$/gm)) {
    script = script.replace(new RegExp(`(?<!:):${name}\\b`, 'g'), `'${value}'`);
  }
  script = script.replace(/^\\set.*$/gm, '');
  const passed: string[] = [];
  await pg.exec(script, { onNotice: (n) => void (n.message?.startsWith('ok - ') && passed.push(n.message)) });
  expect(passed.length).toBe((script.match(/select t\.(ok|fails)\(/g) ?? []).length);
}, 60_000);

test('adding banks to a running project keeps every entry, total and view as it was', async () => {
  const pg = await freshServer('20261225000005');
  const user = await signUp(pg, 'me@test.pk');
  await pg.query(`insert into counterparties (id, user_id, name) values (gen_random_uuid(), $1, 'Huzaifa')`, [user]);
  await pg.query(
    `insert into ledger_entries (id, user_id, idempotency_key, entry_type, counterparty_id, category_id, amount_paisa, occurred_on, recorded_at, notes)
     select gen_random_uuid(), $1, gen_random_uuid(), t.type,
            case when t.type in ('sent', 'returned', 'borrowed', 'repaid') then (select id from counterparties) end,
            case when t.type = 'expense' then (select id from categories where slug = 'fuel') end,
            1000 * n, date '2026-11-20' + n, now(), 'memo ' || n
       from (values ('expense'), ('sent'), ('returned'), ('borrowed'), ('repaid'), ('cash_in')) t(type), generate_series(1, 20) n`,
    [user],
  );
  await pg.query(
    `insert into ledger_entries (id, user_id, idempotency_key, entry_type, counterparty_id, category_id, amount_paisa, occurred_on, recorded_at, reverses_id)
     select gen_random_uuid(), user_id, gen_random_uuid(), entry_type, counterparty_id, category_id, amount_paisa, occurred_on, now(), id
       from ledger_entries where notes = 'memo 7'`,
  );
  const views = ['ledger_entries', 'v_entries', 'v_account_ledger', 'v_counterparty_balances', 'v_counterparty_monthly', 'v_counterparty_yearly', 'v_expense_monthly', 'v_expense_yearly', `dashboard_summary('2026-12-05')`, 'audit_logs'];
  const snapshot = async () => {
    const all: Record<string, unknown> = {};
    for (const v of views) {
      all[v] = (await pg.query(`select to_jsonb(t) - '{wallet_id,to_wallet_id,wallet_name,to_wallet_name}'::text[] as row from ${v} t order by 1`)).rows;
    }
    return all;
  };
  const before = await snapshot();
  await pg.exec(sql('migrations/20261229000006_wallets.sql'));
  expect(await snapshot()).toEqual(before);
  expect((before.ledger_entries as unknown[]).length).toBe(126);
}, 60_000);
