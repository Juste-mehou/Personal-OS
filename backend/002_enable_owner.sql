-- Run AFTER 001_sync.sql and after creating your email/password user in Supabase Auth.
-- Replace the example email with the email you will use to sign in to Personal OS.
-- This enables that one account; it does not enable public workspace access.
insert into pos_private.owner_access(user_id)
select id from auth.users where lower(email)=lower('YOUR_EMAIL_HERE')
on conflict do nothing;

-- Verify that exactly your intended account was enabled.
select u.email, a.user_id
from pos_private.owner_access a join auth.users u on u.id=a.user_id;
