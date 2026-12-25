-- Pocket Ledger 5/5: super admin review functions and owner-only maintenance.
-- The admin sees counts, dates and status. No function returns an amount,
-- an account name or a note.

create function public.admin_metrics()
returns table (users_total bigint, users_active bigint, users_suspended bigint,
               active_last_30_days bigint, entries_total bigint, entries_last_30_days bigint,
               voids_total bigint, receipts_total bigint, receipts_bytes bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_super_admin() then
    raise exception 'Super admin only' using errcode = '42501';
  end if;
  return query select
    (select count(*) from public.user_access),
    (select count(*) from public.user_access where status = 'active'),
    (select count(*) from public.user_access where status = 'suspended'),
    (select count(distinct user_id) from public.ledger_entries where created_at > now() - interval '30 days'),
    (select count(*) from public.ledger_entries),
    (select count(*) from public.ledger_entries where created_at > now() - interval '30 days'),
    (select count(*) from public.ledger_entries where reverses_id is not null),
    (select count(*) from public.receipts),
    (select coalesce(sum(size_bytes), 0)::bigint from public.receipts);
end $$;

create function public.admin_list_accounts()
returns table (user_id uuid, email text, role text, status text, joined_at timestamptz,
               entry_count bigint, last_activity_at timestamptz)
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_super_admin() then
    raise exception 'Super admin only' using errcode = '42501';
  end if;
  -- Looking at the account list is itself recorded.
  insert into public.audit_logs (user_id, actor_id, action) values (auth.uid(), auth.uid(), 'admin.accounts_viewed');
  return query
    select p.user_id, p.email, a.role, a.status, p.created_at, count(e.id), max(e.created_at)
      from public.profiles p
      join public.user_access a on a.user_id = p.user_id
      left join public.ledger_entries e on e.user_id = p.user_id
     group by p.user_id, a.user_id
     order by p.created_at;
end $$;

revoke execute on function public.admin_metrics(), public.admin_list_accounts() from public, anon;
grant  execute on function public.admin_metrics(), public.admin_list_accounts() to authenticated;

-- Permanently removes one person's data on their request. SQL console only.
-- Delete their files from the receipts bucket first, in the Storage screen.
-- Audit rows stay; they hold no financial or personal content.
create function private.erase_user(p_user_id uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform set_config('pocket_ledger.erasing', 'on', true);
  delete from public.receipts       where user_id = p_user_id;
  delete from public.ledger_entries where user_id = p_user_id and reverses_id is not null;
  delete from public.ledger_entries where user_id = p_user_id;
  delete from public.counterparties where user_id = p_user_id;
  delete from public.categories     where user_id = p_user_id;
  delete from public.user_access    where user_id = p_user_id;
  delete from public.profiles       where user_id = p_user_id;
  delete from auth.users            where id = p_user_id;
  perform set_config('pocket_ledger.erasing', '', true);
end $$;
revoke execute on function private.erase_user(uuid) from public;
