'use client';
import { useState } from 'react';
import { useMe } from '@/components/AuthGuard';
import { PageTitle, Ready, SummaryBoxes, Table } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { useLoad } from '@/lib/useLoad';

interface Metrics {
  users_total: number; users_active: number; users_suspended: number; active_last_30_days: number;
  entries_total: number; entries_last_30_days: number; voids_total: number; receipts_total: number; receipts_bytes: number;
}
interface AccountInfo {
  user_id: string; email: string; role: string; status: string; joined_at: string; entry_count: number; last_activity_at: string | null;
}
interface AuditRow {
  id: number; at: string; user_id: string | null; actor_id: string | null; action: string; changed_fields: string[] | null;
}
const PAGE = 50;
const time = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '–');

export default function Admin() {
  const me = useMe();
  // Hiding this is a courtesy. The database refuses these calls for anyone else.
  if (me.role !== 'super_admin') {
    return (
      <>
        <PageTitle>Super admin</PageTitle>
        <p className="panel p-4 text-sm">This page is only for the super admin. Aap ke account par yeh access nahi hai.</p>
      </>
    );
  }
  return <Console />;
}

function Console() {
  const [page, setPage] = useState(0);
  const overview = useLoad('overview', async () => {
    const [metrics, accounts] = await Promise.all([supabase.rpc('admin_metrics').single(), supabase.rpc('admin_list_accounts')]);
    if (metrics.error || accounts.error) throw new Error((metrics.error ?? accounts.error)!.message);
    return { metrics: metrics.data as Metrics, accounts: accounts.data as AccountInfo[] };
  });
  const audit = useLoad(`audit ${page}`, async () => {
    const { data, error } = await supabase.from('audit_logs').select('id, at, user_id, actor_id, action, changed_fields')
      .order('id', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    return data as AuditRow[];
  });
  const emails = new Map(overview.data?.accounts.map((a) => [a.user_id, a.email]));
  return (
    <>
      <PageTitle hint="You can see activity, not finances. Amounts, account names, memos and slips of other users are never shown here.">Super admin</PageTitle>
      <Ready load={overview}>
        {({ metrics: m, accounts }) => (
          <>
            <SummaryBoxes items={[
              { label: 'Users (on hold)', value: `${m.users_total} (${m.users_suspended})` },
              { label: 'Active in last 30 days', value: String(m.active_last_30_days) },
              { label: 'Entries (last 30 days)', value: `${m.entries_total} (${m.entries_last_30_days})` },
              { label: 'Slip photos', value: `${m.receipts_total}, ${(m.receipts_bytes / 1_048_576).toFixed(1)} MB` },
            ]} />
            <h2 className="mb-2 font-semibold">User accounts</h2>
            <Table rows={accounts} rowKey={(a) => a.user_id} empty="No users."
              columns={[
                { head: 'Email', cell: (a) => a.email },
                { head: 'Role', cell: (a) => (a.role === 'super_admin' ? 'Super admin' : 'User') },
                { head: 'Status', cell: (a) => (a.status === 'active' ? 'Active' : 'On hold') },
                { head: 'Joined', cell: (a) => time(a.joined_at) },
                { head: 'Last activity', cell: (a) => time(a.last_activity_at) },
                { head: 'Entries', number: true, cell: (a) => a.entry_count },
              ]} />
          </>
        )}
      </Ready>
      <h2 className="mt-8 mb-2 font-semibold">Audit log</h2>
      <Ready load={audit}>
        {(rows) => (
          <>
            <Table rows={rows} rowKey={(r) => String(r.id)} empty="No records on this page."
              columns={[
                { head: 'Time', cell: (r) => <span className="whitespace-nowrap">{time(r.at)}</span> },
                { head: 'Action', cell: (r) => r.action },
                { head: 'User', cell: (r) => (r.user_id ? (emails.get(r.user_id) ?? r.user_id) : '–') },
                { head: 'Done by', cell: (r) => (r.actor_id ? (emails.get(r.actor_id) ?? r.actor_id) : 'System') },
                { head: 'Fields changed', cell: (r) => r.changed_fields?.join(', ') ?? '–' },
              ]} />
            <div className="mt-3 flex gap-2">
              <button className="btn-quiet" disabled={page === 0} onClick={() => setPage(page - 1)}>Newer</button>
              <button className="btn-quiet" disabled={rows.length < PAGE} onClick={() => setPage(page + 1)}>Older</button>
            </div>
          </>
        )}
      </Ready>
    </>
  );
}
