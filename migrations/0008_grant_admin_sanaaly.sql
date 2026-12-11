-- Grants the 'admin' role to the account the site owner actually logs in
-- with (sanaaly.eg@gmail.com), requested directly in chat on 2026-12-11.
--
-- Why this is needed: `claimAccount` (src/lib/account.functions.ts) only
-- auto-assigns 'admin' to the FIRST email account ever created on the
-- database — every account after that defaults to 'buyer'/'factory'. If
-- this account registered after some other (e.g. a test/dev) account, it
-- never got the admin role, which is exactly why the dashboard and its
-- data ("/admin/*") look empty/inaccessible to it: `requireAdmin` (see
-- src/lib/rbac.ts) rejects every admin-gated query for a non-admin user.
--
-- This does not touch any other existing admin's role — it only sets this
-- one account's role to 'admin', inserting the app_role row if the account
-- had none yet (never registered a role) or updating it if it already had
-- a non-admin role. Idempotent / safe to re-run: a second run is a no-op
-- update to the same value.
update app_role
set role = 'admin'
where user_id = (select id from "user" where lower(email) = lower('sanaaly.eg@gmail.com'));

insert into app_role (user_id, role)
select id, 'admin' from "user"
where lower(email) = lower('sanaaly.eg@gmail.com')
  and not exists (select 1 from app_role where user_id = "user".id);
