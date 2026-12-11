import { useEffect, useRef, useState } from "react";
import { claimAccount, getMyAccess, getMyRole, type MyAccess } from "@/lib/account.functions";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export function useEnsureRole() {
  const { user, isPending } = useCurrentUserState();
  const ran = useRef<string | null>(null);
  useEffect(() => {
    if (isPending || !user || user.isDevFallback) return;
    if (ran.current === user.id) return;
    ran.current = user.id;
    const stored = sessionStorage.getItem("san3-kind");
    sessionStorage.removeItem("san3-kind");
    const kind = stored === "factory" ? "factory" : "auto";
    void claimAccount({ data: { kind } });
  }, [isPending, user]);
}

export type AdminAccessState =
  | { status: "loading" }
  | { status: "denied" }
  /** The real platform-owner account (`app_role = 'admin'`) — unchanged, full access. */
  | { status: "owner" }
  /** A team member signed in with their own account, scoped to their role's permissions. */
  | { status: "employee"; access: Extract<MyAccess, { kind: "employee" }> };

/**
 * Whether the signed-in account may open the admin dashboard, and if so,
 * as the owner (unrestricted, same as before) or as a team member scoped to
 * their assigned role (migrations/0009_roles_and_employee_accounts.sql,
 * `getMyAccess`). Every underlying data call is independently re-checked
 * server-side by `requirePermission` (src/lib/rbac.ts) regardless of what
 * this hook reports — this only drives what the UI shows.
 */
export function useAdminAccess(): AdminAccessState {
  const { user, isPending } = useCurrentUserState();
  const [state, setState] = useState<AdminAccessState>({ status: "loading" });

  useEffect(() => {
    if (isPending) return;
    if (!user || user.isDevFallback) {
      setState({ status: "denied" });
      return;
    }
    let cancel = false;
    void (async () => {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const role = await getMyRole();
        if (cancel) return;
        if (role.role === "admin") {
          setState({ status: "owner" });
          return;
        }
        if (role.role) {
          // Has a real app_role (buyer/factory) — may still be a linked,
          // active team member with a scoped dashboard role.
          const access = await getMyAccess();
          if (cancel) return;
          setState(access.kind === "employee" ? { status: "employee", access } : { status: "denied" });
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      if (!cancel) setState({ status: "denied" });
    })();
    return () => {
      cancel = true;
    };
  }, [isPending, user]);

  return state;
}
