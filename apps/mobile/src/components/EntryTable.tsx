import { ENTRY_LABELS, formatDay, formatPaisa, type AccountRow, type EntryView } from '@pocket-ledger/core';
import { router } from 'expo-router';
import { Table, type Col } from './ui';

export const amount = (paisa: number | null) => (paisa === null ? '' : formatPaisa(paisa, { prefix: false }));
export const typeName = (e: EntryView) => ENTRY_LABELS[e.entry_type].label + (e.state === 'void_entry' ? ' (void)' : '');
const signed = (e: EntryView) => (e.reverses_id ? -e.amount_paisa : e.amount_paisa);
const isOut = (e: EntryView) => e.entry_type === 'sent' || e.entry_type === 'repaid';
const memo = (e: EntryView) => [e.notes, e.receipt_count ? 'Slip' : '', e.is_pending ? 'Waiting to sync' : ''].filter(Boolean).join(' · ');

const DATE: Col<EntryView> = { head: 'Date', width: 100, cell: (e) => formatDay(e.occurred_on) };
const MEMO: Col<EntryView> = { head: 'Memo', width: 140, cell: memo };

const LISTS: Record<'recent' | 'expenses', Col<EntryView>[]> = {
  recent: [
    DATE,
    { head: 'Type', width: 90, cell: typeName },
    { head: 'For', width: 100, cell: (e) => e.counterparty_name ?? e.category_name ?? 'Cash' },
    { head: 'Amount', width: 90, number: true, cell: (e) => amount(signed(e)) },
  ],
  expenses: [
    DATE,
    { head: 'Category', width: 110, cell: (e) => (e.category_name ?? '') + (e.state === 'void_entry' ? ' (void)' : '') },
    { head: 'Amount', width: 90, number: true, cell: (e) => amount(signed(e)) },
    MEMO,
  ],
};
const ACCOUNT: Col<AccountRow>[] = [
  DATE,
  { head: 'Type', width: 85, cell: typeName },
  { head: 'Given', width: 90, number: true, cell: (e) => amount(isOut(e) ? signed(e) : null) },
  { head: 'Received', width: 90, number: true, cell: (e) => amount(isOut(e) ? null : signed(e)) },
  { head: 'Balance', width: 100, number: true, strong: true, cell: (e) => amount(e.running_balance_paisa) },
  MEMO,
];

const shared = {
  rowKey: (e: EntryView) => e.id,
  muted: (e: EntryView) => e.state !== 'posted',
  struck: (e: EntryView) => e.state === 'voided',
  onPress: (e: EntryView) => router.push({ pathname: '/entry/[id]', params: { id: e.id } }),
};
export const EntryTable = ({ rows, view, empty }: { rows: EntryView[]; view: 'recent' | 'expenses'; empty: string }) =>
  <Table {...shared} rows={rows} columns={LISTS[view]} empty={empty} />;
export const AccountTable = ({ rows, empty }: { rows: AccountRow[]; empty: string }) =>
  <Table {...shared} rows={rows} columns={ACCOUNT} empty={empty} />;
