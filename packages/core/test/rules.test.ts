import { expect, test } from 'vitest';
import {
  buildStatement, closingLine, escapeHtml, formatPaisa, isDay, makeEntry, makeVoid, monthRange, parseRupees,
  statementFileName, statementHtml, type LedgerEntry,
} from '../src/index';

test('rupees in and out', () => {
  expect(parseRupees('100,000')).toBe(10_000_000);
  expect(parseRupees('Rs. 50.5')).toBe(5_050);
  for (const bad of ['', '0', '-5', '1.234', 'abc', '1e5', '5 lakh']) expect(parseRupees(bad)).toBeNull();
  expect(formatPaisa(10_000_000)).toBe('Rs. 100,000');
  expect(formatPaisa(-123_456_705)).toBe('-Rs. 1,234,567.05');
});

test('dates', () => {
  expect(monthRange('2028-02-11')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  expect(isDay('2026-02-30')).toBe(false);
  expect(isDay('2026-12-25')).toBe(true);
});

let n = 0;
let clock = Date.parse('2026-12-01T05:00:00Z');
const ctx = { userId: 'u', newId: () => `id-${String(++n).padStart(4, '0')}`, now: () => new Date((clock += 1000)) };
const entry = (entry_type: LedgerEntry['entry_type'], rupees: number, occurred_on: string, notes?: string) =>
  makeEntry({ entry_type, amount_paisa: rupees * 100, occurred_on, counterparty_id: 'huz', notes }, ctx);

test('an entry must have the right owner fields', () => {
  expect(() => makeEntry({ entry_type: 'sent', amount_paisa: 1, occurred_on: '2026-12-01' }, ctx)).toThrow(/account/);
  expect(() => makeEntry({ entry_type: 'expense', amount_paisa: 1, occurred_on: '2026-12-01' }, ctx)).toThrow(/category/);
  expect(() => entry('sent', 0, '2026-12-01')).toThrow(/Amount/);
});

test('statement: opening balance, running balance, voids', () => {
  const wrong = entry('sent', 500_000, '2026-12-02');
  const entries = [
    entry('returned', 30_000, '2026-12-05', 'Easypaisa'),
    entry('sent', 100_000, '2026-11-10', 'Loan'),
    wrong,
    entry('sent', 50_000, '2026-12-01'),
    makeVoid(wrong, 'Typo', ctx),
    entry('returned', 1, '2027-01-01'),
  ];
  const s = buildStatement({ name: 'Huzaifa', entries, from: '2026-12-01', to: '2026-12-31' });
  expect(s.opening_paisa).toBe(10_000_000);
  expect(s.rows.map((r) => r.running_paisa)).toEqual([15_000_000, 12_000_000]);
  expect([s.total_out_paisa, s.total_in_paisa, s.closing_paisa, s.hidden_voids]).toEqual([5_000_000, 3_000_000, 12_000_000, 1]);

  const full = buildStatement({ name: 'Huzaifa', entries, from: '2026-12-01', to: '2026-12-31', includeVoided: true });
  expect(full.rows.map((r) => r.state)).toEqual(['posted', 'voided', 'void_entry', 'posted']);
  expect(full.closing_paisa).toBe(s.closing_paisa);
  expect(closingLine(s, 'Murtaza')).toBe('Huzaifa owes Murtaza Rs. 120,000');
  expect(statementFileName(s)).toBe('Huzaifa-statement-2026-12-01-to-2026-12-31.pdf');
});

test('names and memos cannot inject markup into the PDF', () => {
  const s = buildStatement({
    name: '<img src=x>', from: '2026-12-01', to: '2026-12-31',
    entries: [entry('sent', 5, '2026-12-01', '<script>alert(1)</script>')],
  });
  const html = statementHtml(s, { preparedBy: '"M"', slips: [{ entryId: s.rows[0]!.id, dataUri: 'x" onerror="alert(1)' }] });
  expect(html).not.toMatch(/<script|<img|onerror/);
  expect(html).toContain(escapeHtml('<script>alert(1)</script>'));
});
