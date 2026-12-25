'use client';
import { formatPaisa } from '@pocket-ledger/core';
import type { ReactNode } from 'react';
import type { Loaded } from '@/lib/useLoad';

export function PageTitle({ children, hint, action }: { children: ReactNode; hint?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold">{children}</h1>
        {hint && <p className="mt-1 max-w-2xl text-sm text-soft">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

export function SummaryBoxes({ items }: { items: { label: string; value: string; tone?: 'in' | 'out' }[] }) {
  return (
    <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((i) => (
        <div key={i.label} className="panel p-3">
          <dt className="text-xs text-soft">{i.label}</dt>
          <dd className={`mt-0.5 text-lg font-bold tabular-nums sm:text-xl ${i.tone === 'out' ? 'text-out' : i.tone === 'in' ? 'text-in' : ''}`}>{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Money({ paisa, strong }: { paisa: number | null; strong?: boolean }) {
  if (paisa === null || (paisa === 0 && !strong)) return <span className="text-soft">–</span>;
  return <span className={strong ? 'font-semibold' : ''}>{formatPaisa(paisa, { prefix: false })}</span>;
}

/** Shows loading and error states, then the content. */
export function Ready<T>({ load, children }: { load: Loaded<T>; children: (data: T) => ReactNode }) {
  if (load.error) {
    return (
      <p role="alert" className="panel p-4 text-sm text-out">
        Could not load: {load.error} <button className="btn-text" onClick={load.reload}>Try again</button>
      </p>
    );
  }
  if (load.data === null) return <p className="p-4 text-sm text-soft">Loading…</p>;
  return children(load.data);
}

/** Edited and voided rows stay on record but are hidden until asked for. */
export function ShowOld({ count, value, onChange }: { count: number; value: boolean; onChange: (v: boolean) => void }) {
  if (!count) return null;
  return (
    <label className="mb-2 flex min-h-8 items-center gap-2 text-sm">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      Show old and voided entries ({count})
    </label>
  );
}

export interface Column<T> {
  head: string;
  cell: (row: T) => ReactNode;
  number?: boolean;
}
export function Table<T>({ columns, rows, rowKey, rowClass, empty }: {
  columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string; rowClass?: (row: T) => string; empty: string;
}) {
  if (!rows.length) return <p className="panel p-4 text-sm text-soft">{empty}</p>;
  return (
    <div className="panel overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-rule text-left text-xs text-soft">
            {columns.map((c) => <th key={c.head} scope="col" className={`px-2 py-2 sm:px-3 font-medium whitespace-nowrap ${c.number ? 'text-right' : ''}`}>{c.head}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)} className={`border-b border-rule/60 align-top last:border-0 ${rowClass?.(r) ?? ''}`}>
              {columns.map((c) => <td key={c.head} className={`px-2 py-2 sm:px-3 ${c.number ? 'text-right whitespace-nowrap tabular-nums' : ''}`}>{c.cell(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Toggle<T extends string>({ value, options, onChange, label }: {
  value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap gap-1 rounded-md border border-rule bg-paper p-1">
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}
          className={`min-h-8 cursor-pointer rounded px-3 text-sm ${v === value ? 'bg-brand font-semibold text-white' : 'hover:bg-page'}`}>
          {text}
        </button>
      ))}
    </div>
  );
}
