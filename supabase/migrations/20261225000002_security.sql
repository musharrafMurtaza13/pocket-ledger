-- Pocket Ledger 2/5: grants and row level security.
-- Two layers: grants decide which columns a signed-in user can write at all,
-- policies decide which rows. Nothing is granted to anon.

create function private.is_super_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_access
                  where user_id = (select auth.uid()) and role = 'super_admin' and status = 'active')
$$;
create function private.is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_access
                  where user_id = (select auth.uid()) and status = 'active')
$$;
revoke execute on all functions in schema private from public;
grant usage on schema private to authenticated;
grant execute on function private.is_super_admin(), private.is_active() to authenticated;

-- Start from zero whatever the project's default privileges are.
revoke all on public.profiles, public.user_access, public.categories, public.counterparties,
              public.ledger_entries, public.receipts, public.audit_logs
  from public, anon, authenticated;
revoke all on private.allowed_emails from public, anon, authenticated;

grant select on public.profiles, public.user_access, public.categories, public.counterparties,
                public.ledger_entries, public.receipts, public.audit_logs to authenticated;

-- Server-owned columns (created_at, updated_at, role, status) are left out,
-- so a client cannot set them even on its own rows.
grant update (display_name) on public.profiles to authenticated;
grant insert (id, user_id, slug, name, hint, sort_order), update (name, hint, sort_order)
  on public.categories to authenticated;
grant insert (id, user_id, name, phone, notes, is_archived), update (name, phone, notes, is_archived)
  on public.counterparties to authenticated;
grant insert (id, user_id, idempotency_key, entry_type, counterparty_id, category_id,
              amount_paisa, occurred_on, recorded_at, notes, reverses_id),
      update (notes)
  on public.ledger_entries to authenticated;
grant insert (id, user_id, entry_id, storage_path, mime_type, size_bytes)
  on public.receipts to authenticated;

alter table public.profiles       enable row level security;
alter table public.user_access    enable row level security;
alter table public.categories     enable row level security;
alter table public.counterparties enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.receipts       enable row level security;
alter table public.audit_logs     enable row level security;
alter table private.allowed_emails enable row level security;

create policy own_select on public.profiles       for select to authenticated using ((select auth.uid()) = user_id);
create policy own_update on public.profiles       for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy own_select on public.user_access    for select to authenticated using ((select auth.uid()) = user_id);

create policy own_select on public.categories     for select to authenticated using ((select auth.uid()) = user_id);
create policy own_insert on public.categories     for insert to authenticated
  with check ((select auth.uid()) = user_id and (select private.is_active()));
create policy own_update on public.categories     for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id and (select private.is_active()));

create policy own_select on public.counterparties for select to authenticated using ((select auth.uid()) = user_id);
create policy own_insert on public.counterparties for insert to authenticated
  with check ((select auth.uid()) = user_id and (select private.is_active()));
create policy own_update on public.counterparties for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id and (select private.is_active()));

create policy own_select on public.ledger_entries for select to authenticated using ((select auth.uid()) = user_id);
create policy own_insert on public.ledger_entries for insert to authenticated
  with check ((select auth.uid()) = user_id and (select private.is_active()));
create policy own_update on public.ledger_entries for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id and (select private.is_active()));

create policy own_select on public.receipts       for select to authenticated using ((select auth.uid()) = user_id);
create policy own_insert on public.receipts       for insert to authenticated
  with check ((select auth.uid()) = user_id and (select private.is_active()));

-- The only policy that crosses users. The table holds no amounts, names or notes.
create policy own_or_admin_select on public.audit_logs for select to authenticated
  using ((select auth.uid()) = user_id or (select private.is_super_admin()));
