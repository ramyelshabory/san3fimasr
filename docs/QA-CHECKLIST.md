# Manual QA checklist

Phase 6 of the roadmap calls for "a manual QA checklist for every main flow
(registration, factory approval, sending an order) before every launch."
This is that checklist. Run it against a PR's preview deployment
(`docs/STAGING.md` has the current URLs) before merging, and again against
production after a merge actually goes out.

Check off what passed; anything that fails, note the exact PR/URL/step and
stop before merging further.

## 0. Before you start

- [ ] Confirm `DATABASE_URL` is actually set for this environment (see
      `docs/ROLLBACK.md`'s warning) — otherwise every "it persisted" check
      below is only proving the in-memory fallback works, not Neon.
- [ ] Open the preview in a fresh/incognito window first (logged-out
      state), then a second window signed in as admin, so you can check
      cross-browser visibility, not just "it works in the tab I made it in."

## 1. Registration & login (existing auth, unaffected by Phases 1–3 but worth re-checking after any dependency bump)

- [ ] Sign up with a new email + password; confirm you land signed in.
- [ ] Sign out, sign back in with the same credentials.
- [ ] Google OAuth sign-in still completes (if configured for this
      environment).
- [ ] Request a password reset; confirm the flow still works the way it
      currently does (Phase 4 — real email — isn't done yet, so this still
      shows the code on-screen; that's expected until Phase 4 ships, not a
      new bug).

## 2. Factory listing & admin approval (Phase 1 + Phase 2)

- [ ] As a logged-out visitor, open `/directory` — only `approved`
      factories appear; a factory you know is `pending` must not.
- [ ] As a logged-out visitor, try navigating directly to `/admin` and to
      `/factories` — both must redirect to `/login`, not show the
      dashboard even briefly (this is the Phase 2 server-side guard; a
      flash of real admin data before the redirect would mean it
      regressed).
- [ ] Sign in as a **non-admin** account (a plain registered user with no
      `admin` row in `app_role`) and repeat the above — same redirect.
- [ ] Sign in as **admin**: `/admin` and `/factories` load normally, and
      the pending-factory list shows the ones a logged-out visitor
      couldn't see.
- [ ] As admin, approve a pending factory. Reload `/directory` **in the
      other (logged-out) browser window** — the newly-approved factory
      must now appear there. (This specifically checks that the change
      reached a real shared database, not just the admin's own browser —
      exactly the bug Phase 1 existed to fix.)
- [ ] Check `/sitemap.xml` (Phase 5) — the factory you just approved
      should appear in it within the next request (no cache wait needed
      locally; production has a 10-minute cache header).
- [ ] As admin, edit a factory's quality code / specialties / machines;
      confirm the change is visible after a full page reload, not just
      in-memory in the tab you edited it in.

## 3. Employee roster & permissions (Phase 2)

- [ ] As admin, open `/admin/employees`; add a new employee with one
      module permission.
- [ ] Reload the page — the new employee must still be there (Phase 2
      moved this off localStorage; a reload wiping it would be a
      regression back to the old behavior).
- [ ] Toggle a permission on an existing employee; reload; confirm it
      stuck.
- [ ] Switch "تعمل بصلاحية" (preview-as) to that employee and confirm the
      sidebar only shows the modules they actually have permission for.
- [ ] Remove an employee who was the current "preview as" selection;
      confirm the selector resets to "صاحب العمل" instead of pointing at a
      now-deleted employee.

## 4. Orders (Phase 3 — the bug this phase fixed)

- [ ] As a **logged-out** visitor, open an approved factory's page
      (`/directory/$factoryId`) and submit an order (no sign-in prompt
      should appear — this is intentionally anonymous).
- [ ] Confirm the success message appears and the submit button shows
      "جارِ الإرسال..." briefly, not an instant swap (confirms it's
      actually awaiting a network round-trip, not just flipping local
      state).
- [ ] **In a different browser/session, signed in as admin**, open
      `/admin/orders` — the order just submitted must appear there. This
      is the single most important check in this whole list: before Phase
      3, it would not have appeared at all.
- [ ] As admin, change that order's status (e.g. to "قيد المراجعة");
      reload — the new status persisted.
- [ ] Check the admin dashboard (`/admin`) — its order count and
      "recent orders" panel reflect the order just submitted.

## 5. Audit log (Phase 2 — nothing in the UI shows this yet, so check via data)

- [ ] After approving a factory, changing a price tier, or changing an
      order's status above, confirm a corresponding row exists in
      `audit_log` (via a database client, or ask me to check it for you
      against the environment's actual database once `DATABASE_URL` is
      confirmed real).

## 6. Images & performance (Phase 5)

- [ ] Home page and `/gallery` images load without a visible flash of
      missing image or layout shift.
- [ ] In the browser's network tab, confirm the image requests are
      `.webp` (not `.jpg`) in any browser that supports it — Chrome/Edge/
      Firefox should all pick WebP; Safari before a certain version may
      still fall back to JPEG, which is fine (that's what the fallback is
      for).
- [ ] Run Lighthouse (Chrome DevTools → Lighthouse, or
      `npx lighthouse <url>`) against the **production** URL once deployed
      — not a preview, since preview environments can have different
      caching/perf characteristics. This is the "Lighthouse review before
      launch" item from the plan; it needs a live URL, so it can't be done
      from this sandbox.

## 7. Security headers (Phase 0 — re-check after any `vercel.json` change)

- [ ] `curl -I https://<the-url>` and confirm `Strict-Transport-Security`,
      `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and
      `Permissions-Policy` are all present.
