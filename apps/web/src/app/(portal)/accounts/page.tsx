'use client';
import { balanceCaption, formatDay, formatPaisa, HINTS } from '@pocket-ledger/core';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useMe } from '@/components/AuthGuard';
import { Money, Name, PageTitle, Ready, SummaryBoxes, Table } from '@/components/ui';
import { addAccount, balances } from '@/lib/data';
import { useLoad } from '@/lib/useLoad';

export default function Accounts() {
  const me = useMe();
  const load = useLoad('accounts', balances);
  const [error, setError] = useState<string | null>(null);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      await addAccount(me.userId, String(data.get('name')), String(data.get('phone')));
      form.reset();
      setError(null);
      load.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <>
      <PageTitle hint={HINTS.accounts}>Accounts</PageTitle>
      <form onSubmit={add} className="panel mb-6 flex flex-wrap items-end gap-3 p-4">
        <label className="text-sm font-medium">Name<input name="name" required maxLength={80} placeholder="Huzaifa" className="field mt-1 font-normal" /></label>
        <label className="text-sm font-medium">Phone (optional)<input name="phone" type="tel" maxLength={20} className="field mt-1 font-normal" /></label>
        <button className="btn" disabled={me.status === 'suspended'}>Add account</button>
        {error && <p role="alert" className="w-full text-sm text-out">{error}</p>}
      </form>
      <Ready load={load}>
        {(rows) => (
          <>
            <SummaryBoxes items={[
              { label: 'Receivable (lena hai)', tone: 'in', value: formatPaisa(rows.reduce((s, r) => s + Math.max(r.balance_paisa, 0), 0)) },
              { label: 'Payable (dena hai)', tone: 'out', value: formatPaisa(rows.reduce((s, r) => s + Math.max(-r.balance_paisa, 0), 0)) },
            ]} />
            <Table rows={rows} rowKey={(r) => r.counterparty_id} empty="No accounts yet. Pehla account upar banayein."
              columns={[
                { head: 'Account', cell: (r) => <Link className="font-medium text-brand underline-offset-2 hover:underline" href={`/account/?id=${r.counterparty_id}`}><Name>{r.name}</Name></Link> },
                { head: 'Status', cell: (r) => balanceCaption(r.name, r.balance_paisa) },
                { head: 'Last entry', cell: (r) => (r.last_entry_on ? formatDay(r.last_entry_on) : '–') },
                { head: 'Balance', number: true, cell: (r) => <Money paisa={r.balance_paisa} strong /> },
              ]} />
          </>
        )}
      </Ready>
    </>
  );
}
