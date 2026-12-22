-- Hardening for password_reset (see src/lib/password-reset.server.ts):
--   attempts   -> a code dies after a few wrong guesses
--   created_at -> how many codes were issued for one account recently
-- Every code issued before this migration is invalidated: codes for
-- mobile-number accounts used to be shown to whoever asked for them.
alter table password_reset add column if not exists attempts integer not null default 0;
alter table password_reset add column if not exists created_at timestamptz not null default now();
update password_reset set used = true where used = false;
