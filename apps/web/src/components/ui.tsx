'use client';
import { formatPaisa } from '@pocket-ledger/core';
import type { ReactNode } from 'react';
import type { Loaded } from '@/lib/useLoad';

export function PageTitle({ children, hint, action }: { children: ReactNode; hint?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1>{children}</h1>
        {hint && <p className="mt-1 max-w-2xl text-sm text-soft">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

/** `lead` is the one figure the page is about. It gets the coloured box. */
export function SummaryBoxes({ items }: { items: { label: string; value: string; tone?: 'in' | 'out'; lead?: boolean }[] }) {
  // On a phone the boxes sit two in a row. An odd one out takes the whole row.
  const wide = items[0]?.lead && items.length % 2 === 0 ? items.at(-1) : undefined;
  return (
    <dl className="mb-6 grid grid-cols-2 gap-3 lg:flex">
      {items.map((i) => i.lead ? (
        <div key={i.label} className="col-span-2 rounded-xl bg-linear-to-br from-lead-from to-lead-to p-5 text-white shadow-lift lg:flex-[1.8]">
          <dt className="text-sm text-white/85">{i.label}</dt>
          <dd className="mt-1 text-3xl font-extrabold tracking-tight tabular-nums sm:text-4xl">{i.value}</dd>
        </div>
      ) : (
        <div key={i.label} className={`panel flex flex-col justify-center p-4 lg:flex-1 ${i === wide ? 'col-span-2' : ''}`}>
          <dt className="text-xs text-soft">{i.label}</dt>
          <dd className={`mt-1 text-lg font-bold tabular-nums sm:text-xl ${i.tone === 'out' ? 'text-out' : i.tone === 'in' ? 'text-in' : ''}`}>{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** First letter of the account name in a circle, so names are quicker to find in a list. */
export function Name({ children }: { children: string }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-tint text-xs font-bold text-brand">{[...children.trim()][0]?.toUpperCase()}</span>
      {children}
    </span>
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
          <tr className="border-b border-rule bg-page/60 text-left text-xs text-soft">
            {columns.map((c) => <th key={c.head} scope="col" className={`px-2 py-2.5 sm:px-4 font-semibold whitespace-nowrap ${c.number ? 'text-right' : ''}`}>{c.head}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)} className={`border-b border-rule/60 align-middle last:border-0 hover:bg-page/60 ${rowClass?.(r) ?? ''}`}>
              {columns.map((c) => <td key={c.head} className={`px-2 py-2.5 sm:px-4 ${c.number ? 'text-right whitespace-nowrap tabular-nums' : ''}`}>{c.cell(r)}</td>)}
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
    <div role="group" aria-label={label} className="inline-flex flex-wrap gap-1 rounded-lg border border-rule bg-page p-1">
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}
          className={`min-h-8 cursor-pointer rounded-md px-3 text-sm ${v === value ? 'bg-brand font-semibold text-on-brand' : 'hover:bg-paper'}`}>
          {text}
        </button>
      ))}
    </div>
  );
}
