-- Pocket Ledger 3/5: balances, statements and summaries.
-- security_invoker makes every view obey the caller's row level security.

-- Every entry with its void state. Void pairs stay visible and cancel out.
create view public.v_entries with (security_invoker = true) as
select e.*,
       c.name as counterparty_name,
       k.name as category_name,
       v.id   as voided_by_id,
       case when e.reverses_id is not null then 'void_entry'
            when v.id is not null          then 'voided'
            else 'posted' end as state,
       (select count(*) from public.receipts r where r.entry_id = e.id) as receipt_count
  from public.ledger_entries e
  left join public.counterparties c on c.id = e.counterparty_id
  left join public.categories     k on k.id = e.category_id
  left join public.ledger_entries v on v.reverses_id = e.id;

-- Running balance per account. The order uses only fields the phone also has,
-- so the phone and the server always show the same balance on every line.
create view public.v_account_ledger with (security_invoker = true) as
select v.*,
       sum(v.balance_delta_paisa) over (
         partition by v.user_id, v.counterparty_id
         order by v.occurred_on, v.recorded_at, v.id
         rows unbounded preceding)::bigint as running_balance_paisa
  from public.v_entries v
 where v.bucket = 'counterparty';

create view public.v_counterparty_balances with (security_invoker = true) as
select c.id as counterparty_id, c.user_id, c.name, c.phone, c.is_archived,
       coalesce(sum(e.balance_delta_paisa), 0)::bigint as balance_paisa,
       max(e.occurred_on) as last_entry_on
  from public.counterparties c
  left join public.ledger_entries e on e.counterparty_id = c.id
 group by c.id;

create view public.v_counterparty_monthly with (security_invoker = true) as
select m.*,
       sum(m.net_paisa) over (partition by m.user_id, m.counterparty_id order by m.month)::bigint as closing_balance_paisa
  from (
    select e.user_id, e.counterparty_id, c.name,
           date_trunc('month', e.occurred_on::timestamp)::date as month,
           sum(case when e.entry_type = 'sent'     then  e.balance_delta_paisa else 0 end)::bigint as sent_paisa,
           sum(case when e.entry_type = 'returned' then -e.balance_delta_paisa else 0 end)::bigint as returned_paisa,
           sum(case when e.entry_type = 'borrowed' then -e.balance_delta_paisa else 0 end)::bigint as borrowed_paisa,
           sum(case when e.entry_type = 'repaid'   then  e.balance_delta_paisa else 0 end)::bigint as repaid_paisa,
           sum(e.balance_delta_paisa)::bigint as net_paisa
      from public.ledger_entries e
      join public.counterparties c on c.id = e.counterparty_id
     group by 1, 2, 3, 4) m;

create view public.v_counterparty_yearly with (security_invoker = true) as
select y.*,
       sum(y.net_paisa) over (partition by y.user_id, y.counterparty_id order by y.year)::bigint as closing_balance_paisa
  from (
    select user_id, counterparty_id, name,
           extract(year from month)::int as year,
           sum(sent_paisa)::bigint     as sent_paisa,
           sum(returned_paisa)::bigint as returned_paisa,
           sum(borrowed_paisa)::bigint as borrowed_paisa,
           sum(repaid_paisa)::bigint   as repaid_paisa,
           sum(net_paisa)::bigint      as net_paisa
      from public.v_counterparty_monthly
     group by 1, 2, 3, 4) y;

create view public.v_expense_monthly with (security_invoker = true) as
select e.user_id, e.category_id, k.name,
       date_trunc('month', e.occurred_on::timestamp)::date as month,
       sum(-e.cash_delta_paisa)::bigint as spent_paisa
  from public.ledger_entries e
  join public.categories k on k.id = e.category_id
 where e.bucket = 'personal'
 group by 1, 2, 3, 4;

create view public.v_expense_yearly with (security_invoker = true) as
select user_id, category_id, name, extract(year from month)::int as year,
       sum(spent_paisa)::bigint as spent_paisa
  from public.v_expense_monthly
 group by 1, 2, 3, 4;

-- Summary boxes. The caller passes its own date so "this month" follows the
-- user's calendar, not the server's UTC clock.
create function public.dashboard_summary(p_today date)
returns table (cash_in_hand_paisa bigint, spent_this_month_paisa bigint,
               receivable_paisa bigint, payable_paisa bigint)
language sql stable security invoker set search_path = '' as $$
  select
    (select coalesce(sum(cash_delta_paisa), 0)::bigint from public.ledger_entries),
    (select coalesce(sum(-cash_delta_paisa), 0)::bigint from public.ledger_entries
      where bucket = 'personal'
        and occurred_on >= date_trunc('month', p_today::timestamp)::date
        and occurred_on <  (date_trunc('month', p_today::timestamp) + interval '1 month')::date),
    (select coalesce(sum(balance_paisa), 0)::bigint from public.v_counterparty_balances where balance_paisa > 0),
    (select coalesce(-sum(balance_paisa), 0)::bigint from public.v_counterparty_balances where balance_paisa < 0)
$$;

-- What the account balance was at the end of a given day.
create function public.balance_as_of(p_counterparty_id uuid, p_on date)
returns bigint language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(balance_delta_paisa), 0)::bigint
    from public.ledger_entries
   where counterparty_id = p_counterparty_id and occurred_on <= p_on
$$;

revoke all on public.v_entries, public.v_account_ledger, public.v_counterparty_balances,
              public.v_counterparty_monthly, public.v_counterparty_yearly,
              public.v_expense_monthly, public.v_expense_yearly from public, anon, authenticated;
grant select on public.v_entries, public.v_account_ledger, public.v_counterparty_balances,
                public.v_counterparty_monthly, public.v_counterparty_yearly,
                public.v_expense_monthly, public.v_expense_yearly to authenticated;
revoke execute on function public.dashboard_summary(date), public.balance_as_of(uuid, date) from public, anon;
grant  execute on function public.dashboard_summary(date), public.balance_as_of(uuid, date) to authenticated;
