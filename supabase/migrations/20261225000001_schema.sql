-- Pocket Ledger 1/5: tables, constraints and integrity triggers.
-- Money is stored as whole paisa in bigint. Rs. 100,000 = 10000000 paisa.

create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------- invitations
-- Only emails listed here can create an account. Edited by SQL only.
create table private.allowed_emails (
  email      text primary key check (email = lower(email)),
  note       text,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------------- profiles
create table public.profiles (
  user_id      uuid primary key references auth.users (id) on delete restrict,
  email        text not null,
  display_name text check (char_length(display_name) <= 80),
  currency     char(3) not null default 'PKR' check (currency = 'PKR'),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- Role and status live apart from the profile so that no profile edit can
-- ever touch them. Clients get read access to their own row and nothing else.
create table public.user_access (
  user_id    uuid primary key references public.profiles (user_id) on delete restrict,
  role       text not null default 'user'   check (role   in ('user', 'super_admin')),
  status     text not null default 'active' check (status in ('active', 'suspended')),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------- categories
create table public.categories (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references public.profiles (user_id) on delete restrict,
  slug       text not null check (slug ~ '^[a-z0-9_]{1,40}$'),
  name       text not null check (char_length(name) between 1 and 60),
  hint       text check (char_length(hint) <= 200),   -- Roman English guidance
  sort_order int  not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, slug),
  unique (id, user_id)
);

-- -------------------------------------------------------------- counterparties
create table public.counterparties (
  id          uuid primary key,                       -- generated on the device
  user_id     uuid not null default auth.uid() references public.profiles (user_id) on delete restrict,
  name        text not null check (char_length(btrim(name)) between 1 and 80),
  phone       text check (char_length(phone) <= 20),
  notes       text check (char_length(notes) <= 1000),
  is_archived boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, user_id)
);
create index counterparties_pull_idx on public.counterparties (user_id, updated_at, id);

-- -------------------------------------------------------------- ledger entries
-- One append-only table for every movement of money.
--   expense   personal    I spent it on myself / home
--   sent      account     I gave money (loan, advance, paid on their behalf)
--   returned  account     they gave my money back
--   borrowed  account     I took money from them
--   repaid    account     I gave their money back
--   cash_in   cash        opening balance, salary, any money coming to me
create table public.ledger_entries (
  id              uuid primary key,                   -- generated on the device
  user_id         uuid not null default auth.uid() references public.profiles (user_id) on delete restrict,
  idempotency_key uuid not null,
  entry_type      text not null check (entry_type in
                    ('expense', 'sent', 'returned', 'borrowed', 'repaid', 'cash_in')),
  counterparty_id uuid,
  category_id     uuid,
  amount_paisa    bigint not null check (amount_paisa between 1 and 100000000000000),
  occurred_on     date not null check (occurred_on between '2000-01-01' and '2100-12-31'),
  recorded_at     timestamptz not null,               -- device clock, used for order within a day
  notes           text check (char_length(notes) <= 1000),
  reverses_id     uuid,
  created_at      timestamptz not null default now(), -- server clock, cannot be set by clients
  updated_at      timestamptz not null default now(),

  bucket text not null generated always as (
    case entry_type when 'expense' then 'personal'
                    when 'cash_in' then 'cash'
                    else 'counterparty' end) stored,

  -- Positive: they owe me. Negative: I owe them.
  balance_delta_paisa bigint not null generated always as (
    (case when entry_type in ('sent', 'repaid')       then  amount_paisa
          when entry_type in ('returned', 'borrowed') then -amount_paisa
          else 0 end) * (case when reverses_id is null then 1 else -1 end)) stored,

  -- Effect on the cash in my hand.
  cash_delta_paisa bigint not null generated always as (
    (case when entry_type in ('cash_in', 'returned', 'borrowed') then amount_paisa
          else -amount_paisa end) * (case when reverses_id is null then 1 else -1 end)) stored,

  constraint ledger_entries_idempotency unique (user_id, idempotency_key),
  constraint ledger_entries_one_reversal unique (reverses_id),
  unique (id, user_id),

  -- user_id is part of each foreign key, so a row can never point at
  -- another user's account, category or entry.
  foreign key (counterparty_id, user_id) references public.counterparties (id, user_id) on delete restrict,
  foreign key (category_id, user_id)     references public.categories (id, user_id)     on delete restrict,
  foreign key (reverses_id, user_id)     references public.ledger_entries (id, user_id) on delete restrict,

  constraint ledger_entries_shape check (
    case entry_type
      when 'expense' then category_id is not null and counterparty_id is null
      when 'cash_in' then category_id is null     and counterparty_id is null
      else                category_id is null     and counterparty_id is not null
    end),
  constraint ledger_entries_not_self check (reverses_id is distinct from id)
);
create index ledger_entries_account_idx on public.ledger_entries (user_id, counterparty_id, occurred_on, recorded_at, id);
create index ledger_entries_date_idx    on public.ledger_entries (user_id, occurred_on);
create index ledger_entries_pull_idx    on public.ledger_entries (user_id, updated_at, id);

-- ------------------------------------------------------------------- receipts
-- The path is derived from the ids, so a row cannot name a file outside
-- the owner's folder: <user_id>/<entry_id>/<receipt_id>.jpg
create table public.receipts (
  id           uuid primary key,                      -- generated on the device
  user_id      uuid not null default auth.uid() references public.profiles (user_id) on delete restrict,
  entry_id     uuid not null,
  storage_path text not null unique,
  mime_type    text not null default 'image/jpeg' check (mime_type = 'image/jpeg'),
  size_bytes   int  not null check (size_bytes between 1 and 5242880),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  foreign key (entry_id, user_id) references public.ledger_entries (id, user_id) on delete restrict,
  constraint receipts_path check (
    storage_path = user_id::text || '/' || entry_id::text || '/' || id::text || '.jpg')
);
create index receipts_entry_idx on public.receipts (entry_id);
create index receipts_pull_idx  on public.receipts (user_id, updated_at, id);

-- ------------------------------------------------------------------ audit log
-- Holds what happened, never amounts, names or note text.
create table public.audit_logs (
  id             bigint generated always as identity primary key,
  at             timestamptz not null default now(),
  user_id        uuid,            -- whose data
  actor_id       uuid,            -- who did it (null = SQL console / system)
  action         text not null,
  table_name     text,
  row_id         uuid,
  changed_fields text[]
);
create index audit_logs_user_idx on public.audit_logs (user_id, at desc);
create index audit_logs_at_idx   on public.audit_logs (at desc);

-- ================================================================= triggers
create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

create trigger touch before update on public.profiles       for each row execute function private.touch_updated_at();
create trigger touch before update on public.user_access    for each row execute function private.touch_updated_at();
create trigger touch before update on public.categories     for each row execute function private.touch_updated_at();
create trigger touch before update on public.counterparties for each row execute function private.touch_updated_at();

-- Entries: only the memo may change. This also stops service_role and the
-- SQL console, which row level security does not.
create function private.guard_entry_update() returns trigger
language plpgsql set search_path = '' as $$
declare
  -- Generated columns are not filled in yet in a BEFORE trigger. They follow
  -- from the protected columns, so they are left out of the comparison.
  skip constant text[] := array['notes', 'updated_at', 'bucket', 'balance_delta_paisa', 'cash_delta_paisa'];
begin
  if (to_jsonb(new) - skip) is distinct from (to_jsonb(old) - skip) then
    raise exception 'Ledger entries are immutable. Add a void entry instead.' using errcode = '42501';
  end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;
create trigger guard_update before update on public.ledger_entries
  for each row execute function private.guard_entry_update();

create function private.block_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Set only inside private.erase_user(), which no client can call.
  if tg_op = 'DELETE' and tg_table_name <> 'audit_logs'
     and current_setting('pocket_ledger.erasing', true) = 'on' then
    return old;
  end if;
  raise exception '% is not allowed on %', tg_op, tg_table_name using errcode = '42501';
end $$;
create trigger no_delete before delete on public.ledger_entries for each row execute function private.block_change();
create trigger no_delete before delete on public.counterparties for each row execute function private.block_change();
create trigger no_change before update or delete on public.receipts   for each row execute function private.block_change();
create trigger no_change before update or delete on public.audit_logs for each row execute function private.block_change();
create trigger no_truncate before truncate on public.ledger_entries for each statement execute function private.block_change();
create trigger no_truncate before truncate on public.audit_logs     for each statement execute function private.block_change();

-- A void entry must be an exact mirror of the entry it cancels.
create function private.check_reversal() returns trigger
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
  return new;
end $$;
create trigger check_reversal before insert on public.ledger_entries
  for each row execute function private.check_reversal();

-- Audit trail. Field names only, so the admin can review it without
-- reading anyone's finances.
create function private.write_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  n jsonb := to_jsonb(new);
  o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  fields text[];
  act text;
begin
  if tg_op = 'UPDATE' then
    select array_agg(k order by k) into fields
      from jsonb_object_keys(n) k
     where k <> 'updated_at' and n -> k is distinct from o -> k;
    if fields is null then return null; end if;
  end if;
  act := case
    when tg_table_name = 'ledger_entries' and tg_op = 'INSERT' and n ->> 'reverses_id' is not null then 'entry.voided'
    when tg_table_name = 'ledger_entries' and tg_op = 'INSERT' then 'entry.created'
    when tg_table_name = 'ledger_entries' then 'entry.notes_changed'
    else tg_table_name || case tg_op when 'INSERT' then '.created' else '.updated' end
  end;
  insert into public.audit_logs (user_id, actor_id, action, table_name, row_id, changed_fields)
  values ((n ->> 'user_id')::uuid, auth.uid(), act, tg_table_name,
          coalesce(n ->> 'id', n ->> 'user_id')::uuid, fields);
  return null;
end $$;
create trigger audit after insert or update on public.ledger_entries for each row execute function private.write_audit();
create trigger audit after insert or update on public.counterparties for each row execute function private.write_audit();
create trigger audit after insert or update on public.user_access    for each row execute function private.write_audit();
create trigger audit after insert           on public.receipts       for each row execute function private.write_audit();

-- ================================================================== sign-up
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.allowed_emails a where a.email = lower(new.email)) then
    raise exception 'This email has not been invited to Pocket Ledger' using errcode = '42501';
  end if;

  insert into public.profiles (user_id, email, display_name)
  values (new.id, lower(new.email), left(new.raw_user_meta_data ->> 'full_name', 80));
  insert into public.user_access (user_id) values (new.id);

  insert into public.categories (user_id, slug, name, hint, sort_order) values
    (new.id, 'fuel',        'Fuel / Petrol', 'Bike ya gari ka petrol, CNG ya diesel yahan likhein.', 10),
    (new.id, 'groceries',   'Groceries',     'Ghar ka rashan, sabzi, doodh wagera yahan add karein.', 20),
    (new.id, 'electricity', 'Electricity',   'Bijli ka bill yahan add karein. Bill ki photo bhi laga sakte hain.', 30),
    (new.id, 'utilities',   'Gas / Water / Internet', 'Gas, pani, internet ya mobile ka bill yahan likhein.', 40),
    (new.id, 'kids',        'Kids',          'Bachon ki fees, kapray, khilonay ya diapers yahan likhein.', 50),
    (new.id, 'medical',     'Medical',       'Doctor ki fees aur dawai ka kharcha yahan likhein.', 60),
    (new.id, 'transport',   'Transport',     'Rickshaw, bus ya ride ka kiraya yahan likhein.', 70),
    (new.id, 'food_out',    'Food outside',  'Bahar ka khana ya chai yahan likhein.', 80),
    (new.id, 'home',        'Home / Repair', 'Ghar ka kiraya, marammat ya saman yahan likhein.', 90),
    (new.id, 'other',       'Other',         'Jo kharcha kisi aur category mein na aaye, woh yahan likhein.', 999);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();
