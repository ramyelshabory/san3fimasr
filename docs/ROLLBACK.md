# Rollback plan

Phase 6 of the roadmap calls for "keeping the last working version of the
code and the database before any major deploy." This covers that, plus two
concrete, already-verified risks found while writing it — read those first,
they matter more than the rollback mechanics below.

## ⚠️ Action needed from you: Google sign-in is broken in production (and always was)

Found while debugging an admin login failure ("Invalid redirect URI"): the
"الدخول بحساب جوجل" button federates through a shared **Grok auth broker**
(`auth.grok.me`) — infrastructure that belongs to the sandbox this app was
originally built in, not to this standalone Vercel deployment. With no
per-app `GROK_AUTH_CLIENT_ID`/`GROK_AUTH_CLIENT_SECRET` injected, the app
falls back to one shared **preview** client that the broker only accepts
from `*.grok-sandbox.com` hosts — so Google sign-in was never going to work
on `san3fimasr.com`, `sanaaly.net`, or even the bare `.vercel.app` domain.
This isn't something the recent domain changes broke; it was missing from
day one of this independent deployment.

**Immediate workaround (already works, no setup needed):** register with
email + password instead of the Google button. The first real email account
in the database automatically becomes admin.

**Proper fix (code already done, needs your Google Cloud credentials):**
this app now also supports native Google sign-in — registered directly with
Google, with nothing going through the broker — but it only activates once
you add your own OAuth client:

1. Go to [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials)
   (create a project first if you don't have one).
2. Configure the **OAuth consent screen** if you haven't already (External,
   add an app name and your support email; `san3fimasr.com` as an
   authorized domain).
3. **Create Credentials → OAuth client ID**, type **Web application**.
4. **Authorized JavaScript origins**: add `https://www.san3fimasr.com` (and
   `https://sanaaly.net` / `https://www.sanaaly.net` if you want Google
   sign-in to work from that domain too).
5. **Authorized redirect URIs**: add
   `https://www.san3fimasr.com/api/auth/callback/google` (and the matching
   `https://sanaaly.net/api/auth/callback/google` /
   `https://www.sanaaly.net/api/auth/callback/google` if you added the
   origins above for them).
6. Copy the **Client ID** and **Client secret** it gives you.
7. Add **three** Vercel environment variables (Production + Preview, same
   place as `DATABASE_URL` and `RESEND_API_KEY`):
   - `GOOGLE_CLIENT_ID` — the client ID
   - `GOOGLE_CLIENT_SECRET` — the client secret
   - `VITE_GOOGLE_OAUTH_ENABLED` — set to exactly `true` (this one is NOT a
     secret — it's a plain flag the app's front-end code needs to know
     which sign-in call to make; it's safe to see in the browser)
8. Tell me once all three are added — I'll confirm the two secrets exist
   (without reading their values) and that the flag reads `true`, then
   redeploy.

Until this is done, the Google button still fails the same way it always
has — nothing is made worse by leaving it unset, X sign-in is unaffected
(it already has its own separate, unrelated problem — it's still on the
broker and out of scope for this fix), and email/password sign-in already
works today.

## ✅ Resolved (2026-12-10): `DATABASE_URL` is now set, and PR #3 landed safely

Both warnings below were real at the time they were written. Since then:
`DATABASE_URL` was added on Vercel via the native Neon marketplace
integration (Production + Preview, confirmed via the Vercel API), and PR #3's
content was merged to `main` together with PR #4 (never on its own), so the
build-failure scenario described below never happened in practice. Left
as-is for the historical record of what the risk was and how it was found.

## ⚠️ Before any of this matters: `DATABASE_URL` is not set on Vercel at all

Checked directly against the live Vercel project (`san3fimasr`, team
`ramy-83e5`): it currently has **zero environment variables configured, for
any environment** (production, preview, or development).

`src/lib/db.ts` is deliberately built to fail soft when `DATABASE_URL` is
unset — it silently falls back to an embedded, **in-memory, per-instance**
PGLite database instead of erroring:

> Active backend: real Neon when `DATABASE_URL` is set (deployed/configured
> sandbox), otherwise a local embedded PGLite ... so the app has a working
> database even with nothing configured — the live preview included.

That fallback is the right call for a sandbox with no deploy target, but it
means that **right now, both the live preview deployments above and
whatever is on production are running on that in-memory fallback, not on a
real Neon database** — every Phase 1–3 migration (factories, products,
orders, employees, audit log) is correctly written and tested against
Postgres semantics (PGLite is Postgres-compatible), but none of it is
actually durable yet in the deployed app, because there is nothing to
connect to.

This is the single biggest risk in the entire roadmap and it has nothing to
do with code — it's a missing piece of Vercel project configuration:

1. Get (or create, in the Neon console) a Postgres connection string for
   this project's Neon database.
2. Add it as a Vercel **Environment Variable**, named `DATABASE_URL`,
   targeting at least **Production** and **Preview**, in the Vercel
   dashboard (Project → Settings → Environment Variables) or via
   `vercel env add DATABASE_URL`.
3. This has to be done by you, not by an assistant, in any form — a
   database connection string is a credential (it embeds a password), the
   same category as an API key. No tool, mine or otherwise, should ever be
   asked to type that string in for you, even into a legitimate first-party
   Vercel settings field. (I checked that this project has no Neon/Postgres
   marketplace integration installed either, which would have set this
   automatically — it was never connected.)
4. After you add it, tell me and I'll confirm (via the Vercel API, which
   can list *that a variable exists* without ever reading its value) that
   it actually landed on both Production and Preview, and redeploy the open
   PRs' branches so their previews pick it up and the smoke-testing in
   `docs/STAGING.md` actually reflects Neon instead of a fresh in-memory
   database on every cold start.

## ⚠️ Known bad combination: never merge PR #3 by itself

Checked the real Vercel build log for PR #3's branch
(`feat/phase1b-ui-real-database`, deployment `dpl_DAeELu9QuYY1zigE1SEWKqem4ucR`):
it actually failed to build on Vercel's infrastructure —

```
[import-protection] Import denied in client environment
Denied by file pattern: **/*.server.*
Importer: src/lib/factories.ts:56:29
Import: "@/lib/factories.server"
```

This is the same `*.server.*` bundler rule PR #4 discovered and fixed by
renaming `factories.server.ts` → `factories.functions.ts` (and the other
two files it touched). The fix lives in PR #4, not PR #3. **If PR #3 is
ever merged to `main` on its own, without #4 on top of it, production will
fail to build** — the Vercel deployment above is live proof of exactly
that failure, not a hypothetical. Merge order matters here: #1 → #2 → #3 →
#4 → #5 → #6, never skipping or reordering, and ideally merged close
together rather than left stacked for a long time.

## ⚠️ Also worth checking: the custom domain may not be connected to this Vercel project

The Vercel project's own domain list currently shows only
`san3fimasr.vercel.app` — no `san3fimasr.com` or `www.san3fimasr.com`
attached. The app's own code (meta tags in `src/routes/__root.tsx`, the new
sitemap, `vercel.json`'s intended audience) all assume
`https://www.san3fimasr.com` is the live production URL. If that domain is
actually meant to point at this project, add it under Project → Settings →
Domains and confirm DNS; if it's already connected under a different
Vercel team/project than the one this session queried, this note doesn't
apply — just worth a two-minute check before assuming production traffic
is reaching this project at all.

## Rolling back a bad code deploy (Vercel)

Vercel keeps every previous production deployment and can redirect
production traffic to any of them instantly — this needs no new tooling,
it's a built-in platform feature:

- **Dashboard**: Project → Deployments → find the last known-good
  production deployment → "..." menu → **Instant Rollback**.
- **Via the Vercel API/CLI**: `vercel rollback <deployment-url-or-id>`, or
  the equivalent API call, naming the deployment to roll back *to*.

As of this writing the two most recent production deployments (both on
`main`, both currently marked as rollback candidates) are:

- `dpl_HespnZo3eZwS32M6KnvgqRSP5oRD` — `san3fimasr-8fmlnb200-ramy-83e5.vercel.app`
- `dpl_FBsQQ9txKfurcHroRJTCoRwQnsbi` — `san3fimasr-rfsb8f4lr-ramy-83e5.vercel.app`

Once any of the Phase 1–6 PRs are merged to `main` and deployed, update this
list (or just check the dashboard's rollback-candidate list, which is
always current) before relying on it — don't trust this file's deployment
IDs once new ones exist.

Rolling back the code does **not** roll back the database — see below.

## Rolling back a bad database migration (Neon)

This repo's migration runner (`scripts/migration-plan.mjs` /
`src/lib/db.ts`) only ever applies forward (`migrations/000N_*.sql`, each
tracked in a `_migrations` table, same pattern across 0001–0005) — there is
no down-migration tooling, by design, to keep migrations simple and
reviewable. Safety instead comes from Neon itself, assuming `DATABASE_URL`
is actually pointed at Neon (see the warning above):

1. **Before any migration that changes existing data** (not just adds a
   table — e.g. anything with an `alter table ... drop` or a backfill),
   take a manual snapshot first: Neon console → Branches → create a branch
   off the current state, or trigger a manual backup if your plan supports
   it.
2. Neon also keeps automatic **point-in-time recovery** on paid plans
   (typically several days of history) — confirm what window your Neon
   project's plan actually includes; this isn't something I can check
   without Neon credentials, which this session doesn't have.
3. To recover: in the Neon console, create a new branch from a timestamp
   just before the bad migration ran, verify its data looks right, then
   either point `DATABASE_URL` at that branch or restore it over the
   original — Neon's own docs cover the exact click-path, since this is a
   Neon-console action, not something scriptable from here without Neon
   API credentials.
4. A migration this repo has not needed yet, and should avoid until truly
   necessary: anything that drops a column or table outright. Prefer
   additive migrations (add the new column, backfill, switch reads over,
   only drop the old column in a later, separate migration once the switch
   is confirmed safe) — this is cheap insurance against exactly the kind of
   mistake a rollback plan exists for.

## ⚠️ Action needed from you: `RESEND_API_KEY` is not set yet (Phase 4 — email)

Phase 4 of the roadmap fixes a real security bug, not just a missing
feature: `requestPasswordReset` (`src/lib/account.functions.ts`) used to
return the plaintext password-reset code directly in its API response
(displayed on-screen in `src/routes/login.tsx`) instead of emailing it —
meaning anyone who knew a user's email could request and read their reset
code without ever touching that inbox. That's now fixed in code: the code
is only ever shown on-screen as a **fallback for when no email provider is
configured** (local/dev/preview); once a real provider is wired up, the
code is emailed and never leaves the server.

To turn that on in production:

1. Create a free account at [resend.com](https://resend.com) (no credit
   card needed for the free tier — 3,000 emails/month, 100/day).
2. Create an API key in the Resend dashboard.
3. Add it as a Vercel **Environment Variable**, named `RESEND_API_KEY`,
   targeting Production and Preview — same place, same process as
   `DATABASE_URL` above (Project → Settings → Environment Variables).
4. This has to be done by you, not by an assistant — an API key is a
   credential, same category as the database connection string above. No
   tool should ever type it in for you, even into a legitimate first-party
   Vercel settings field.
5. Optional, for better deliverability and a properly branded "from"
   address instead of Resend's shared sandbox sender: verify
   `san3fimasr.com` as a sending domain in the Resend dashboard (it'll give
   you a few DNS records — TXT for SPF/DKIM — to add at GoDaddy, the same
   place the site's own DNS records already live), then add
   `EMAIL_FROM="صنع في مصر <noreply@san3fimasr.com>"` as another Vercel env
   var. Without this step, email still works via Resend's shared sender —
   it's a polish step, not a blocker.
6. After you add `RESEND_API_KEY`, tell me and I'll confirm (the same way
   as `DATABASE_URL`, via the Vercel API listing that the variable exists
   without ever reading its value) that it landed, then redeploy so the
   fix takes effect in Preview/Production immediately instead of waiting
   for the next unrelated deploy.

Until this is set, password reset still works exactly as it always has
(code shown on-screen) — nothing breaks by leaving it unset, it's just
not yet closing the security gap described above.

## The actual rule this whole file boils down to

Don't deploy a migration-bearing PR to production until: (a) its preview
deployment (`docs/STAGING.md`) has been clicked through per
`docs/QA-CHECKLIST.md`, and (b) you've confirmed `DATABASE_URL` is real
Neon, not the in-memory fallback — otherwise every finding from (a) is
describing a database that resets on the next cold start, not the one
production will actually run on.
