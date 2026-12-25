import { balanceDelta, byLedgerOrder, type AccountEntryType, type LedgerEntry } from './entries';

export interface StatementRow {
  id: string;
  occurred_on: string;
  entry_type: AccountEntryType;
  state: 'posted' | 'voided' | 'void_entry';
  /** Money that went from me to them, or null. */
  out_paisa: number | null;
  /** Money that came from them to me, or null. */
  in_paisa: number | null;
  running_paisa: number;
  notes: string | null;
  receipts: number;
}

export interface Statement {
  name: string;
  from: string;
  to: string;
  opening_paisa: number;
  closing_paisa: number;
  total_out_paisa: number;
  total_in_paisa: number;
  rows: StatementRow[];
  hidden_voids: number;
}

/**
 * Statement for one account. `entries` must hold the account's whole history,
 * because the opening balance is everything before `from`.
 * By default a voided entry and its void row are both left out. They share a
 * date and cancel out, so every balance stays right.
 */
export function buildStatement(input: {
  name: string;
  entries: LedgerEntry[];
  from: string;
  to: string;
  includeVoided?: boolean;
  receiptCounts?: Map<string, number>;
}): Statement {
  const voided = new Set(input.entries.flatMap((e) => (e.reverses_id ? [e.reverses_id] : [])));
  let running = 0;
  let opening = 0;
  let totalOut = 0;
  let totalIn = 0;
  let hidden = 0;
  const rows: StatementRow[] = [];

  for (const e of [...input.entries].sort(byLedgerOrder)) {
    if (e.occurred_on > input.to) break;
    const state = e.reverses_id ? 'void_entry' : voided.has(e.id) ? 'voided' : 'posted';
    const inRange = e.occurred_on >= input.from;
    if (state !== 'posted' && !input.includeVoided) {
      if (inRange && state === 'voided') hidden += 1;
      continue;
    }
    const delta = balanceDelta(e);
    running += delta;
    if (!inRange) {
      opening = running;
      continue;
    }
    const isOut = e.entry_type === 'sent' || e.entry_type === 'repaid';
    const signed = e.reverses_id ? -e.amount_paisa : e.amount_paisa;
    if (isOut) totalOut += signed;
    else totalIn += signed;
    rows.push({
      id: e.id,
      occurred_on: e.occurred_on,
      entry_type: e.entry_type as AccountEntryType,
      state,
      out_paisa: isOut ? signed : null,
      in_paisa: isOut ? null : signed,
      running_paisa: running,
      notes: e.notes,
      receipts: input.receiptCounts?.get(e.id) ?? 0,
    });
  }
  return {
    name: input.name, from: input.from, to: input.to,
    opening_paisa: opening, closing_paisa: running,
    total_out_paisa: totalOut, total_in_paisa: totalIn,
    rows, hidden_voids: hidden,
  };
}

export function statementFileName(s: Pick<Statement, 'name' | 'from' | 'to'>): string {
  const safe = s.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'account';
  return `${safe}-statement-${s.from}-to-${s.to}.pdf`;
}
