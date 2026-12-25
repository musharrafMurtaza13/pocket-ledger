-- Run in the Supabase SQL editor. Replace the example addresses.

-- 1. BEFORE anyone signs in: invite the accounts.
insert into private.allowed_emails (email, note) values
  ('you@example.com',     'owner'),
  ('brother@example.com', 'brother');

-- 2. AFTER your own first sign-in: make yourself super admin.
-- update public.user_access a set role = 'super_admin'
--   from public.profiles p where p.user_id = a.user_id and p.email = 'you@example.com';

-- Suspend an account (it can still read its own data, but cannot write):
-- update public.user_access a set status = 'suspended'
--   from public.profiles p where p.user_id = a.user_id and p.email = 'brother@example.com';
