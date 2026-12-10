# Staging

Phase 6 of the roadmap calls for "a separate staging environment on Vercel
(preview deployments)". Checking the actual Vercel project
(`san3fimasr`, team `ramy-83e5`) confirmed this already exists and needs no
new setup: the project's GitHub integration is connected, and **every
branch pushed to GitHub already gets its own live preview deployment**,
automatically, on every push. No code change was needed for this part of
Phase 6 — it just needed confirming and documenting.

## What this means in practice

Every open PR in this repo already has a real, running preview you (or
anyone testing) can click into instead of only reading the diff:

| PR | Branch | Preview |
|---|---|---|
| #2 | `feat/phase1-real-database` | https://san3fimasr-1jgud28ld-ramy-83e5.vercel.app |
| #3 | `feat/phase1b-ui-real-database` | **fails to build** — see `docs/ROLLBACK.md` → "Known bad combination" |
| #4 | `feat/phase2-rbac` | https://san3fimasr-g18d570bo-ramy-83e5.vercel.app |
| #5 | `feat/phase3-orders` | https://san3fimasr-gbeikwbig-ramy-83e5.vercel.app |
| #6 | `feat/phase5-content-seo-perf` | https://san3fimasr-5syzvagxx-ramy-83e5.vercel.app |

(Phase 6's own branch, `feat/phase6-safe-deploy`, gets one too, once pushed.)

These URLs are stable for the life of the branch — pushing a new commit to
the same branch updates the same preview URL, it doesn't make a new one.

## Already protected

The project already has **Vercel SSO protection enabled for every
deployment except the custom production domain** (`ssoProtection.enabled:
true, deploymentType: "all_except_custom_domains"`). That means every
preview URL above already requires a Vercel team login to open — a
stranger finding one of these links can't see the Beta data inside it.
This was already configured before this phase; nothing needed to change
here either.

## What to actually do with this

Before merging any of the open PRs, open its preview URL (table above) and
click through the specific flow that PR touches, instead of only trusting
`tsc`/`eslint`/local `vite build` — those catch type and bundler errors,
not "does this actually look right in a browser" or "does this specific
Vercel account's environment behave like my local PGlite smoke tests
predicted." See `docs/QA-CHECKLIST.md` for what to actually click through.
