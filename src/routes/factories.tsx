import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { getMyRole } from "@/lib/account.functions";

/**
 * Layout route for `/factories` and `/factories/$factoryId` (the admin
 * factory list + editor) — same server-side admin guard as `admin.tsx`.
 * See that file's header comment for why this exists alongside the
 * `useAdminAccess()` check `DashboardShell` already does client-side.
 */
export const Route = createFileRoute("/factories")({
  beforeLoad: async () => {
    let role: string | null = null;
    try {
      role = (await getMyRole()).role;
    } catch {
      role = null;
    }
    if (role !== "admin") {
      throw redirect({ to: "/login" });
    }
  },
  component: () => <Outlet />,
});
