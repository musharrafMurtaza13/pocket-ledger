-- Security and accounting tests. Any failure aborts with a message.
\set ON_ERROR_STOP on
set client_min_messages = notice;
create schema t;
grant usage on schema t to authenticated, anon;

create function t.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FAILED: %', label; end if;
  raise notice 'ok - %', label;
end $$;
-- The statement must fail with exactly this SQLSTATE.
create function t.fails(stmt text, code text, label text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    if sqlstate <> code then raise exception 'FAILED: % (got % %)', label, sqlstate, sqlerrm; end if;
    raise notice 'ok - %', label;
    return;
  end;
  raise exception 'FAILED: % (statement was allowed)', label;
end $$;
create function t.login(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, false) $$;

\set A '''aaaaaaaa-0000-4000-8000-000000000001'''
\set B '''bbbbbbbb-0000-4000-8000-000000000002'''
\set HUZ '''11111111-0000-4000-8000-000000000001'''
\set E1 '''e0000000-0000-4000-8000-000000000001'''

insert into private.allowed_emails (email) values ('a@test.pk'), ('b@test.pk');
select t.fails($$insert into auth.users (email) values ('stranger@test.pk')$$, '42501', 'uninvited email cannot sign up');
insert into auth.users (id, email) values (:A, 'A@test.pk'), (:B, 'b@test.pk');
select t.ok((select count(*) from public.categories where user_id = :A) = 10, 'sign-up seeds categories');

-- ------------------------------------------------------------ user A at work
set role authenticated;
select t.login(:A);
insert into public.counterparties (id, name) values (:HUZ, 'Huzaifa');
insert into public.ledger_entries (id, idempotency_key, entry_type, counterparty_id, amount_paisa, occurred_on, recorded_at, notes) values
  (:E1,                                    gen_random_uuid(), 'sent',     :HUZ, 10000000, '2026-11-10', '2026-11-10 10:00+05', 'Loan'),
  ('e0000000-0000-4000-8000-000000000002', gen_random_uuid(), 'sent',     :HUZ,  5000000, '2026-12-01', '2026-12-01 10:00+05', null),
  ('e0000000-0000-4000-8000-000000000003', gen_random_uuid(), 'returned', :HUZ,  3000000, '2026-12-05', '2026-12-05 10:00+05', 'Easypaisa');
insert into public.ledger_entries (id, idempotency_key, entry_type, amount_paisa, occurred_on, recorded_at) values
  ('e0000000-0000-4000-8000-000000000004', gen_random_uuid(), 'cash_in', 50000000, '2026-11-01', now());
insert into public.ledger_entries (id, idempotency_key, entry_type, category_id, amount_paisa, occurred_on, recorded_at)
  select 'e0000000-0000-4000-8000-000000000005', gen_random_uuid(), 'expense', id, 500000, '2026-12-06', now() from public.categories where slug = 'fuel';

select t.ok((select array_agg(running_balance_paisa order by occurred_on) from public.v_account_ledger where counterparty_id = :HUZ)
            = array[10000000, 15000000, 12000000]::bigint[], 'running balance on each line');
select t.ok(public.balance_as_of(:HUZ, '2026-12-01') = 15000000, 'balance up to a chosen date');
select t.ok((select row(cash_in_hand_paisa, spent_this_month_paisa, receivable_paisa, payable_paisa)
             from public.dashboard_summary('2026-12-25')) = row(37500000::bigint, 500000::bigint, 12000000::bigint, 0::bigint),
            'dashboard boxes');
select t.ok((select row(sent_paisa, returned_paisa, net_paisa, closing_balance_paisa) from public.v_counterparty_monthly
             where month = '2026-12-01') = row(5000000::bigint, 3000000::bigint, 2000000::bigint, 12000000::bigint), 'monthly account summary');
select t.ok((select row(sent_paisa, returned_paisa, closing_balance_paisa) from public.v_counterparty_yearly
             where year = 2026) = row(15000000::bigint, 3000000::bigint, 12000000::bigint), 'yearly account summary');
select t.ok((select spent_paisa from public.v_expense_yearly where year = 2026) = 500000, 'yearly expense summary');

-- ---------------------------------------------------------------- immutability
select t.fails($$update public.ledger_entries set amount_paisa = 1$$,        '42501', 'amount cannot be edited');
select t.fails($$update public.ledger_entries set occurred_on = '2026-01-01'$$, '42501', 'date cannot be edited');
select t.fails($$delete from public.ledger_entries$$,                        '42501', 'entry cannot be deleted');
select t.fails($$delete from public.counterparties$$,                        '42501', 'account cannot be deleted');
update public.ledger_entries set notes = 'Loan for bike' where id = :E1;
select t.ok((select notes from public.ledger_entries where id = :E1) = 'Loan for bike', 'memo can be edited');
select t.fails($$insert into public.ledger_entries (id, idempotency_key, entry_type, amount_paisa, occurred_on, recorded_at, created_at)
  values (gen_random_uuid(), gen_random_uuid(), 'cash_in', 1, '2026-12-01', now(), '2020-01-01')$$, '42501', 'server timestamp cannot be faked');
select t.fails($$insert into public.ledger_entries (id, idempotency_key, entry_type, amount_paisa, occurred_on, recorded_at)
  values (gen_random_uuid(), gen_random_uuid(), 'sent', 1, '2026-12-01', now())$$, '23514', 'sent entry needs an account');

-- ------------------------------------------------------------------ void rules
select t.fails($$insert into public.ledger_entries (id, idempotency_key, entry_type, counterparty_id, amount_paisa, occurred_on, recorded_at, reverses_id)
  values (gen_random_uuid(), gen_random_uuid(), 'sent', '11111111-0000-4000-8000-000000000001', 999, '2026-11-10', now(), 'e0000000-0000-4000-8000-000000000001')$$,
  '23514', 'void must match the original amount');
insert into public.ledger_entries (id, idempotency_key, entry_type, counterparty_id, amount_paisa, occurred_on, recorded_at, reverses_id) values
  ('e0000000-0000-4000-8000-0000000000f1', 'f0000000-0000-4000-8000-0000000000f1', 'sent', :HUZ, 10000000, '2026-11-10', now(), :E1);
select t.ok(public.balance_as_of(:HUZ, '2026-12-31') = 2000000, 'void removes the amount from the balance');
select t.ok((select count(*) from public.ledger_entries where counterparty_id = :HUZ) = 4, 'both rows stay in history');
select t.ok((select state from public.v_entries where id = :E1) = 'voided', 'original shows as voided');
select t.fails($$insert into public.ledger_entries (id, idempotency_key, entry_type, counterparty_id, amount_paisa, occurred_on, recorded_at, reverses_id)
  values (gen_random_uuid(), gen_random_uuid(), 'sent', '11111111-0000-4000-8000-000000000001', 10000000, '2026-11-10', now(), 'e0000000-0000-4000-8000-000000000001')$$,
  '23505', 'an entry can be voided only once');
select t.fails($$insert into public.ledger_entries (id, idempotency_key, entry_type, counterparty_id, amount_paisa, occurred_on, recorded_at, reverses_id)
  values (gen_random_uuid(), gen_random_uuid(), 'sent', '11111111-0000-4000-8000-000000000001', 10000000, '2026-11-10', now(), 'e0000000-0000-4000-8000-0000000000f1')$$,
  '23514', 'a void entry cannot be voided');

-- ------------------------------------------------------------- banks and cash
insert into public.wallets (id, name, kind, opening_paisa, opening_on) values
  ('a0000000-0000-4000-8000-000000000001', 'Meezan', 'bank', 10000000, '2026-12-10'),
  ('a0000000-0000-4000-8000-000000000002', 'Cash',   'cash',  1000000, '2026-12-10');
select t.ok((select count(*) from public.v_wallet_balances where balance_paisa = opening_paisa) = 2, 'older entries do not touch a new bank');
insert into public.ledger_entries (id, idempotency_key, entry_type, counterparty_id, wallet_id, to_wallet_id, amount_paisa, occurred_on, recorded_at) values
  ('d0000000-0000-4000-8000-000000000001', gen_random_uuid(), 'transfer', null, 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 2000000, '2026-12-11', '2026-12-11 10:00+05'),
  ('d0000000-0000-4000-8000-000000000002', gen_random_uuid(), 'sent',     :HUZ, 'a0000000-0000-4000-8000-000000000001', null, 3000000, '2026-12-12', '2026-12-12 10:00+05'),
  ('d0000000-0000-4000-8000-000000000003', gen_random_uuid(), 'returned', :HUZ, 'a0000000-0000-4000-8000-000000000002', null, 3000000, '2026-12-13', '2026-12-13 10:00+05');
select t.ok((select array_agg(running_balance_paisa order by occurred_on) from public.v_wallet_ledger where ledger_wallet_id = 'a0000000-0000-4000-8000-000000000001')
            = array[8000000, 5000000]::bigint[], 'bank running balance starts from the opening balance');
select t.ok((select balance_paisa from public.v_wallet_balances where name = 'Cash') = 6000000, 'transfer and returned cash reach the cash account');
select t.ok((select sum(cash_delta_paisa) from public.ledger_entries where entry_type = 'transfer') = 0
        and (select count(*) from public.v_account_ledger where entry_type = 'transfer') = 0, 'a transfer is not spending and not a loan');
select t.fails($$insert into public.ledger_entries (id, idempotency_key, entry_type, wallet_id, to_wallet_id, amount_paisa, occurred_on, recorded_at)
  values (gen_random_uuid(), gen_random_uuid(), 'transfer', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 1, '2026-12-12', now())$$, '23514', 'transfer needs two different accounts');
select t.fails($$insert into public.ledger_entries (id, idempotency_key, entry_type, wallet_id, amount_paisa, occurred_on, recorded_at)
  values (gen_random_uuid(), gen_random_uuid(), 'cash_in', 'a0000000-0000-4000-8000-000000000001', 1, '2026-12-09', now())$$, '23514', 'entry older than the opening balance cannot name the bank');
select t.fails($$update public.wallets set opening_on = '2026-12-12' where name = 'Meezan'$$, '23514', 'opening date cannot move past existing entries');
select t.fails($$update public.ledger_entries set wallet_id = null where entry_type = 'sent'$$, '42501', 'bank of an entry cannot be edited');
select t.fails($$delete from public.wallets$$, '42501', 'bank cannot be deleted');
select t.fails($$insert into public.wallets (id, name, kind, opening_on) values (gen_random_uuid(), ' meezan', 'bank', '2026-12-10')$$, '23505', 'bank names are unique');
insert into public.ledger_entries (id, idempotency_key, entry_type, counterparty_id, amount_paisa, occurred_on, recorded_at, reverses_id)
  select gen_random_uuid(), gen_random_uuid(), entry_type, counterparty_id, amount_paisa, occurred_on, now(), id from public.ledger_entries where id::text like 'd0000000%';
select t.ok((select count(*) from public.v_wallet_balances where balance_paisa = opening_paisa) = 2, 'a void returns the money to the same bank');
select t.ok((select running_balance_paisa from public.v_wallet_ledger where ledger_wallet_id = 'a0000000-0000-4000-8000-000000000001'
             order by occurred_on desc, recorded_at desc, id desc limit 1) = 10000000, 'bank ledger ends on the balance');

-- Replay of the same void after a lost response.
insert into public.ledger_entries (id, idempotency_key, entry_type, counterparty_id, amount_paisa, occurred_on, recorded_at, reverses_id) values
  ('e0000000-0000-4000-8000-0000000000f1', 'f0000000-0000-4000-8000-0000000000f1', 'sent', :HUZ, 10000000, '2026-11-10', now(), :E1)
  on conflict (user_id, idempotency_key) do nothing;
select t.ok((select count(*) from public.ledger_entries where counterparty_id = :HUZ) = 8, 'replayed sync adds nothing');

insert into public.receipts (id, entry_id, storage_path, size_bytes) values
  ('c0000000-0000-4000-8000-000000000001', :E1, :A || '/' || :E1 || '/c0000000-0000-4000-8000-000000000001.jpg', 1000);
insert into storage.objects (bucket_id, name) values ('receipts', :A || '/' || :E1 || '/c0000000-0000-4000-8000-000000000001.jpg');
select t.fails($$insert into public.receipts (id, entry_id, storage_path, size_bytes) values
  (gen_random_uuid(), 'e0000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002/x/y.jpg', 1000)$$, '23514', 'receipt path must be in own folder');

-- -------------------------------------------------------------- user B isolated
select t.login(:B);
select t.ok((select count(*) from public.ledger_entries)  = 0, 'B sees none of A''s entries');
select t.ok((select count(*) from public.counterparties)  = 0, 'B sees none of A''s accounts');
select t.ok((select count(*) from public.receipts)        = 0, 'B sees none of A''s receipts');
select t.ok((select count(*) from storage.objects)        = 0, 'B sees none of A''s files');
select t.ok((select count(*) from public.profiles)        = 1, 'B sees only own profile');
select t.ok((select count(*) from public.categories where user_id <> :B) = 0, 'B sees only own categories');
select t.ok((select count(*) from public.audit_logs where user_id <> :B) = 0, 'B sees only own audit rows');
select t.ok((select count(*) from public.v_account_ledger) + (select count(*) from public.v_counterparty_balances)
          + (select count(*) from public.v_counterparty_monthly) + (select count(*) from public.v_expense_monthly) + (select count(*) from public.v_entries)
          + (select count(*) from public.wallets) + (select count(*) from public.v_wallet_ledger) + (select count(*) from public.v_wallet_balances) = 0, 'views do not leak');
select t.ok(public.balance_as_of(:HUZ, '2026-12-31') = 0, 'functions do not leak');
with u as (update public.ledger_entries set notes = 'hacked' returning 1) select t.ok((select count(*) from u) = 0, 'B cannot edit A''s memos');
select t.fails($$insert into public.counterparties (id, user_id, name) values (gen_random_uuid(), 'aaaaaaaa-0000-4000-8000-000000000001', 'x')$$, '42501', 'B cannot write as A');
select t.fails($$insert into public.ledger_entries (id, idempotency_key, entry_type, counterparty_id, amount_paisa, occurred_on, recorded_at)
  values (gen_random_uuid(), gen_random_uuid(), 'sent', '11111111-0000-4000-8000-000000000001', 1, '2026-12-01', now())$$, '23503', 'B cannot post to A''s account');
select t.fails($$insert into public.ledger_entries (id, idempotency_key, entry_type, wallet_id, amount_paisa, occurred_on, recorded_at)
  values (gen_random_uuid(), gen_random_uuid(), 'cash_in', 'a0000000-0000-4000-8000-000000000001', 1, '2026-12-12', now())$$, '23503', 'B cannot use A''s bank');
select t.fails($$insert into storage.objects (bucket_id, name) values ('receipts', 'aaaaaaaa-0000-4000-8000-000000000001/e/x.jpg')$$, '42501', 'B cannot upload to A''s folder');

-- ------------------------------------------------------------------ privileges
select t.fails($$update public.user_access set role = 'super_admin'$$,       '42501', 'user cannot make self admin');
select t.fails($$insert into public.user_access (user_id, role) values ('bbbbbbbb-0000-4000-8000-000000000002', 'super_admin')$$, '42501', 'user cannot insert an admin row');
select t.fails($$select * from public.admin_metrics()$$,                     '42501', 'user cannot read admin metrics');
select t.fails($$select * from public.admin_list_accounts()$$,               '42501', 'user cannot list accounts');
select t.fails($$insert into public.audit_logs (action) values ('fake')$$,   '42501', 'user cannot write audit rows');
select t.fails($$select * from private.allowed_emails$$,                     '42501', 'user cannot read the invite list');
select t.fails($$select private.erase_user('aaaaaaaa-0000-4000-8000-000000000001')$$, '42501', 'user cannot erase accounts');

set role anon;
select set_config('request.jwt.claims', '', false);
select t.fails($$select * from public.ledger_entries$$,  '42501', 'signed-out visitor cannot read entries');
select t.fails($$select * from public.wallets$$,         '42501', 'signed-out visitor cannot read banks');
select t.fails($$select * from public.v_entries$$,       '42501', 'signed-out visitor cannot read views');
select t.fails($$select * from public.admin_metrics()$$, '42501', 'signed-out visitor cannot call admin functions');
select t.fails($$select * from public.dashboard_summary('2026-12-01')$$, '42501', 'signed-out visitor cannot call dashboard');

-- ----------------------------------------------------------------- super admin
reset role;
update public.user_access set role = 'super_admin' where user_id = :B;
set role authenticated;
select t.login(:B);
select t.ok((select entries_total from public.admin_metrics()) = 12, 'admin sees counts');
select t.ok((select count(*) from public.admin_list_accounts()) = 2, 'admin sees account list');
select t.ok((select count(*) from public.audit_logs where user_id = :A) > 0, 'admin sees audit log');
select t.ok((select count(*) from public.audit_logs where action = 'admin.accounts_viewed') = 1, 'admin access is itself logged');
select t.ok((select count(*) from public.ledger_entries) = 0, 'admin still cannot read anyone''s entries');
select t.ok((select count(*) from storage.objects) = 0, 'admin still cannot open anyone''s receipts');

-- ------------------------------------------------------------- even the owner
reset role;
select t.fails($$update public.ledger_entries set amount_paisa = 1$$, '42501', 'SQL console cannot edit amounts');
select t.fails($$delete from public.ledger_entries$$,                 '42501', 'SQL console cannot delete entries');
select t.fails($$update public.audit_logs set action = 'x'$$,         '42501', 'audit log cannot be edited');
select t.fails($$delete from public.audit_logs$$,                     '42501', 'audit log cannot be deleted');
select t.fails($$truncate public.audit_logs$$,                        '42501', 'audit log cannot be truncated');

update public.user_access set status = 'suspended' where user_id = :A;
set role authenticated;
select t.login(:A);
select t.ok((select count(*) from public.ledger_entries) = 12, 'suspended user can still read own data');
select t.fails($$insert into public.counterparties (id, name) values (gen_random_uuid(), 'x')$$, '42501', 'suspended user cannot write');

reset role;
select private.erase_user(:A);
select t.ok((select count(*) from public.ledger_entries where user_id = :A) + (select count(*) from public.wallets where user_id = :A) = 0, 'erase_user removes data on request');
select t.fails($$delete from public.audit_logs$$, '42501', 'audit log survives erase');
