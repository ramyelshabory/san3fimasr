import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { getMyRole } from "@/lib/account.functions";

/**
 * Layout route for every `/admin/*` page: a server-side guard that runs
 * BEFORE the page is rendered (on the initial SSR request, and on every
 * client-side navigation into this subtree), rather than the purely visual
 * `useAdminAccess()` check `DashboardShell` already does inside the page
 * itself. `getMyRole()` is itself server-verified (reads the real session +
 * `app_role` row — see account.functions.ts / rbac.ts), so this is
 * not a second, separate trust decision — it is the same check, just run
 * one step earlier so a non-admin is redirected before the route's data
 * loaders and components ever start.
 *
 * Note: every mutating server function already independently calls
 * `requireAdmin()` regardless of this guard (factories.functions.ts,
 * employees.functions.ts) — that is, and remains, the real security boundary.
 * This guard is defense-in-depth / better UX, not a new trust boundary.
 */
export const Route = createFileRoute("/admin")({
  beforeLoad: async () => {
    let role: string | null = null;
    try {
      role = (await getMyRole()).role;
    } catch {
      // Signed out (getMyRole throws 401) or any other resolution failure —
      // treat as "not admin" either way.
      role = null;
    }
    if (role !== "admin") {
      throw redirect({ to: "/login" });
    }
  },
  component: () => <Outlet />,
});
