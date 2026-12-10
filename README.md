# san3fimasr (صنع في مصر)

A marketplace connecting capital owners with Egyptian factories/workshops.
Built on TanStack Start, Postgres (Neon), and Better Auth.

## Before deploying

Read these first — in order, they'll save you from the mistakes already
found while building Phase 6 of the roadmap:

1. [`docs/ROLLBACK.md`](docs/ROLLBACK.md) — **read the two warnings at the
   top before anything else.** `DATABASE_URL` is not currently configured
   on Vercel at all, and PR #3 must never be merged without PR #4 on top of
   it (confirmed via a real failed Vercel build, not a guess).
2. [`docs/STAGING.md`](docs/STAGING.md) — every branch already gets a live
   preview deployment; this lists the current ones.
3. [`docs/QA-CHECKLIST.md`](docs/QA-CHECKLIST.md) — the manual checklist to
   run against a preview before merging it, and against production after.
