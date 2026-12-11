import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { getMyAccess } from "@/lib/account.functions";

/**
 * Layout route for every `/admin/*` page: a server-side guard that runs
 * BEFORE the page is rendered (on the initial SSR request, and on every
 * client-side navigation into this subtree), rather than the purely visual
 * `useAdminAccess()` check `DashboardShell` already does inside the page
 * itself. `getMyAccess()` is itself server-verified (reads the real session
 * + `app_role`/`employee`/`role` rows — see account.functions.ts / rbac.ts),
 * so this is not a second, separate trust decision — it is the same check,
 * just run one step earlier so a denied account is redirected before the
 * route's data loaders and components ever start.
 *
 * `kind !== "none"` lets through BOTH the platform owner (`app_role =
 * 'admin'`) and an active team member linked to a role
 * (migrations/0009_roles_and_employee_accounts.sql) — which modules/actions
 * that team member actually gets is then decided per-page by `Gate` and,
 * independently and authoritatively, by `requirePermission` on every
 * mutating/listing server function (that is, and remains, the real security
 * boundary — this guard is defense-in-depth / better UX, not a new one).
 */
export const Route = createFileRoute("/admin")({
  beforeLoad: async () => {
    let kind: "admin" | "employee" | "none" = "none";
    try {
      kind = (await getMyAccess()).kind;
    } catch {
      // Signed out (getMyAccess throws 401) or any other resolution failure
      // — treat as "no access" either way.
      kind = "none";
    }
    if (kind === "none") {
      throw redirect({ to: "/login" });
    }
  },
  component: () => <Outlet />,
});
