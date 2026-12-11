import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { getMyAccess } from "@/lib/account.functions";

/**
 * Layout route for `/factories` and `/factories/$factoryId` (the admin
 * factory list + editor) — same server-side guard as `admin.tsx`. See that
 * file's header comment for why this exists alongside the `useAdminAccess()`
 * check `DashboardShell` already does client-side, and why `kind !== "none"`
 * (not literally `"admin"`) is the right check now that a linked, active
 * team member (migrations/0009_roles_and_employee_accounts.sql) can reach
 * the dashboard too.
 */
export const Route = createFileRoute("/factories")({
  beforeLoad: async () => {
    let kind: "admin" | "employee" | "none" = "none";
    try {
      kind = (await getMyAccess()).kind;
    } catch {
      kind = "none";
    }
    if (kind === "none") {
      throw redirect({ to: "/login" });
    }
  },
  component: () => <Outlet />,
});
