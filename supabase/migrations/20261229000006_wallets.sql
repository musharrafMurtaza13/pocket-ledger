-- Pocket Ledger 6: banks and cash ("wallets"), and transfers between them.
-- Safe on a database that already holds entries: no row is changed or removed.
-- Older entries simply have no wallet. Everything happens, or nothing does.
begin;

-- -------------------------------------------------------------------- wallets
-- A bank account or cash in hand. The opening balance is what it held when
-- tracking began, so only entries from opening_on onwards may name it.
create table public.wallets (
  id            uuid primary key,                     -- generated on the device
  user_id       uuid not null default auth.uid() references public.profiles (user_id) on delete restrict,
  name          text not null check (char_length(btrim(name)) between 1 and 60),
  kind          text not null check (kind in ('bank', 'cash')),
  opening_paisa bigint not null default 0 check (opening_paisa between -100000000000000 and 100000000000000),
  opening_on    date not null check (opening_on between '2000-01-01' and '2100-12-31'),
  is_archived   boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, user_id)
);
create unique index wallets_name_idx on public.wallets (user_id, lower(btrim(name)));
create index wallets_pull_idx on public.wallets (user_id, updated_at, id);

-- ------------------------------------------------------------- ledger entries
--   transfer  my own money moved between two wallets. Not spending, not a loan.
-- These views read the two generated columns that are rebuilt below.
drop view public.v_account_ledger, public.v_entries, public.v_expense_yearly, public.v_expense_monthly;

alter table public.ledger_entries
  add column wallet_id    uuid,                       -- where the money left from or came into
  add column to_wallet_id uuid,                       -- transfers only: where it went
  drop column bucket,
  drop column cash_delta_paisa,
  drop constraint ledger_entries_entry_type_check,
  drop constraint ledger_entries_shape;

alter table public.ledger_entries
  add column bucket text not null generated always as (
    case entry_type when 'expense'  then 'personal'
                    when 'cash_in'  then 'cash'
                    when 'transfer' then 'transfer'
                    else 'counterparty' end) stored,
  -- Effect on all my money together, banks and cash. A transfer changes nothing.
  add column cash_delta_paisa bigint not null generated always as (
    (case when entry_type in ('cash_in', 'returned', 'borrowed') then amount_paisa
          when entry_type = 'transfer' then 0
          else -amount_paisa end) * (case when reverses_id is null then 1 else -1 end)) stored,
  add constraint ledger_entries_entry_type_check check (entry_type in
    ('expense', 'sent', 'returned', 'borrowed', 'repaid', 'cash_in', 'transfer')),
  add constraint ledger_entries_shape check (
    case entry_type
      when 'expense'  then category_id is not null and counterparty_id is null     and to_wallet_id is null
      when 'cash_in'  then category_id is null     and counterparty_id is null     and to_wallet_id is null
      when 'transfer' then category_id is null     and counterparty_id is null
                       and wallet_id is not null and to_wallet_id is not null and wallet_id <> to_wallet_id
      else                 category_id is null     and counterparty_id is not null and to_wallet_id is null
    end),
  add constraint ledger_entries_wallet_fk    foreign key (wallet_id, user_id)
    references public.wallets (id, user_id) on delete restrict,
  add constraint ledger_entries_to_wallet_fk foreign key (to_wallet_id, user_id)
    references public.wallets (id, user_id) on delete restrict;
create index ledger_entries_wallet_idx    on public.ledger_entries (user_id, wallet_id, occurred_on)    where wallet_id is not null;
create index ledger_entries_to_wallet_idx on public.ledger_entries (user_id, to_wallet_id, occurred_on) where to_wallet_id is not null;

-- ------------------------------------------------------------------- triggers
-- As before, and a void now always returns the money to the wallet it left.
-- The wallets are copied here, so a client that does not send them is still right.
create or replace function private.check_reversal() returns trigger
language plpgsql set search_path = '' as $$
declare o public.ledger_entries;
begin
  if new.reverses_id is null then return new; end if;

  select * into o from public.ledger_entries
   where id = new.reverses_id and user_id = new.user_id;
  if not found then
    raise exception 'Entry to void was not found' using errcode = '23503';
  end if;
  if o.reverses_id is not null then
    raise exception 'A void entry cannot itself be voided' using errcode = '23514';
  end if;
  if (new.entry_type, new.amount_paisa, new.occurred_on)
       is distinct from (o.entry_type, o.amount_paisa, o.occurred_on)
     or new.counterparty_id is distinct from o.counterparty_id
     or new.category_id     is distinct from o.category_id then
    raise exception 'A void entry must match the entry it cancels' using errcode = '23514';
  end if;
  new.wallet_id    := o.wallet_id;
  new.to_wallet_id := o.to_wallet_id;
  return new;
end $$;

-- The opening balance already contains everything before opening_on.
create function private.check_wallet_date() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.reverses_id is null and exists (
    select 1 from public.wallets w
     where w.id in (new.wallet_id, new.to_wallet_id) and w.user_id = new.user_id
       and new.occurred_on < w.opening_on) then
    raise exception 'This entry is older than the opening balance of the bank or cash account' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger check_wallet_date before insert on public.ledger_entries
  for each row execute function private.check_wallet_date();

create function private.guard_wallet_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.opening_on > old.opening_on and exists (
    select 1 from public.ledger_entries e
     where new.id in (e.wallet_id, e.to_wallet_id) and e.user_id = new.user_id
       and e.occurred_on < new.opening_on and e.reverses_id is null
       and not exists (select 1 from public.ledger_entries v where v.reverses_id = e.id)) then
    raise exception 'There are entries before this opening date' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger guard_update before update on public.wallets for each row execute function private.guard_wallet_update();
create trigger touch        before update on public.wallets for each row execute function private.touch_updated_at();
create trigger no_delete    before delete on public.wallets for each row execute function private.block_change();
create trigger audit after insert or update on public.wallets for each row execute function private.write_audit();

revoke execute on function private.check_wallet_date(), private.guard_wallet_update() from public;

-- ----------------------------------------------------------- grants and rules
revoke all on public.wallets from public, anon, authenticated;
grant select on public.wallets to authenticated;
grant insert (id, user_id, name, kind, opening_paisa, opening_on, is_archived),
      update (name, kind, opening_paisa, opening_on, is_archived)
  on public.wallets to authenticated;
grant insert (wallet_id, to_wallet_id) on public.ledger_entries to authenticated;

alter table public.wallets enable row level security;
create policy own_select on public.wallets for select to authenticated using ((select auth.uid()) = user_id);
create policy own_insert on public.wallets for insert to authenticated
  with check ((select auth.uid()) = user_id and (select private.is_active()));
create policy own_update on public.wallets for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id and (select private.is_active()));

-- --------------------------------------------------------------------- views
create view public.v_entries with (security_invoker = true) as
select e.*,
       c.name as counterparty_name,
       k.name as category_name,
       w.name as wallet_name,
       t.name as to_wallet_name,
       v.id   as voided_by_id,
       case when e.reverses_id is not null then 'void_entry'
            when v.id is not null          then 'voided'
            else 'posted' end as state,
       (select count(*) from public.receipts r where r.entry_id = e.id) as receipt_count
  from public.ledger_entries e
  left join public.counterparties c on c.id = e.counterparty_id
  left join public.categories     k on k.id = e.category_id
  left join public.wallets        w on w.id = e.wallet_id
  left join public.wallets        t on t.id = e.to_wallet_id
  left join public.ledger_entries v on v.reverses_id = e.id;

create view public.v_account_ledger with (security_invoker = true) as
select v.*,
       sum(v.balance_delta_paisa) over (
         partition by v.user_id, v.counterparty_id
         order by v.occurred_on, v.recorded_at, v.id
         rows unbounded preceding)::bigint as running_balance_paisa
  from public.v_entries v
 where v.bucket = 'counterparty';

-- Every movement of every wallet. A transfer appears twice, once on each side.
create view public.v_wallet_ledger with (security_invoker = true) as
select v.*, w.id as ledger_wallet_id, s.delta_paisa as wallet_delta_paisa,
       (w.opening_paisa + sum(s.delta_paisa) over (
         partition by w.id
         order by v.occurred_on, v.recorded_at, v.id
         rows unbounded preceding))::bigint as running_balance_paisa
  from public.v_entries v
 cross join lateral (values
         (v.wallet_id, case when v.entry_type <> 'transfer' then v.cash_delta_paisa
                            when v.reverses_id is null then -v.amount_paisa else v.amount_paisa end),
         (v.to_wallet_id, case when v.reverses_id is null then v.amount_paisa else -v.amount_paisa end)
       ) as s (wallet_id, delta_paisa)
  join public.wallets w on w.id = s.wallet_id;

create view public.v_wallet_balances with (security_invoker = true) as
select w.id, w.user_id, w.name, w.kind, w.opening_paisa, w.opening_on, w.is_archived, w.created_at,
       (w.opening_paisa + coalesce(sum(l.wallet_delta_paisa), 0))::bigint as balance_paisa,
       max(l.occurred_on) as last_entry_on
  from public.wallets w
  left join public.v_wallet_ledger l on l.ledger_wallet_id = w.id
 group by w.id;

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

revoke all on public.v_entries, public.v_account_ledger, public.v_wallet_ledger, public.v_wallet_balances,
              public.v_expense_monthly, public.v_expense_yearly from public, anon, authenticated;
grant select on public.v_entries, public.v_account_ledger, public.v_wallet_ledger, public.v_wallet_balances,
                public.v_expense_monthly, public.v_expense_yearly to authenticated;

-- -------------------------------------------------------------- maintenance
create or replace function private.erase_user(p_user_id uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform set_config('pocket_ledger.erasing', 'on', true);
  delete from public.receipts       where user_id = p_user_id;
  delete from public.ledger_entries where user_id = p_user_id and reverses_id is not null;
  delete from public.ledger_entries where user_id = p_user_id;
  delete from public.wallets        where user_id = p_user_id;
  delete from public.counterparties where user_id = p_user_id;
  delete from public.categories     where user_id = p_user_id;
  delete from public.user_access    where user_id = p_user_id;
  delete from public.profiles       where user_id = p_user_id;
  delete from auth.users            where id = p_user_id;
  perform set_config('pocket_ledger.erasing', '', true);
end $$;

-- Tells the Supabase API about the new table straight away.
notify pgrst, 'reload schema';
commit;
