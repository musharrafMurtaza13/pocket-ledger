import { expect, test } from 'vitest';
import { freshServer, sql } from './helpers';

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
