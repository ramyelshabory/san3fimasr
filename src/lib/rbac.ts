/**
 * Shared server-side RBAC helpers: the real `admin` role check (also used
 * directly by `getMyRole`/`useAdminAccess` to gate the dashboard itself) and
 * a tiny audit-log writer for sensitive admin actions. Server-only.
 */
import { getSql } from "@/lib/db";

/** Throws a 403 unless the authenticated caller has the `admin` role. */
export async function requireAdmin(userId: string): Promise<void> {
  const sql = await getSql();
  const rows = await sql<{ role: string }>`select role from app_role where user_id = ${userId}`;
  if (rows[0]?.role !== "admin") {
    const err = new Error("Forbidden") as Error & { status: number };
    err.status = 403;
    throw err;
  }
}

export type PermissionAction = "view" | "add" | "edit" | "delete" | "approve";

function forbidden(): never {
  const err = new Error("Forbidden") as Error & { status: number };
  err.status = 403;
  throw err;
}

/**
 * The real `admin` app_role (the account that registered first / was
 * granted admin, see claimAccount in account.functions.ts) always has full
 * access — unconditionally, with no table lookup beyond `app_role` itself.
 * This is the SAME check `requireAdmin` does; `hasAdminRole` just returns a
 * boolean instead of throwing, so callers can fall through to the
 * finer-grained employee/role check below instead of failing outright.
 */
async function hasAdminRole(userId: string): Promise<boolean> {
  const sql = await getSql();
  const rows = await sql<{ role: string }>`select role from app_role where user_id = ${userId}`;
  return rows[0]?.role === "admin";
}

/**
 * Whether `userId` may perform `action` on dashboard module `moduleId` —
 * the real-database version of the per-employee permission matrix the
 * project's planning doc describes (site-updates.pdf, section 3): named
 * roles ("مدير عام" / "مشرف جودة" / …) each granting a set of
 * (module, action) pairs to the team members an admin assigns them to.
 *
 * The real `admin` account (the platform owner) always passes, exactly as
 * `requireAdmin` already behaved everywhere — this is purely additive: it
 * adds a SECOND way to pass (an active employee row, linked to this
 * `userId`, whose role grants `action` on `moduleId`), never a way to lose
 * access the owner already had.
 */
export async function hasPermission(
  userId: string,
  moduleId: string,
  action: PermissionAction,
): Promise<boolean> {
  if (await hasAdminRole(userId)) return true;
  const sql = await getSql();
  const rows = await sql<{ permissions: unknown }>`
    select r.permissions
    from employee e
    join role r on r.id = e.role_id
    where e.account_user_id = ${userId} and e.active = true
  `;
  const permissions = rows[0]?.permissions as Record<string, string[]> | undefined;
  return Boolean(permissions?.[moduleId]?.includes(action));
}

/** Throws a 403 unless `hasPermission(userId, moduleId, action)` is true. */
export async function requirePermission(
  userId: string,
  moduleId: string,
  action: PermissionAction,
): Promise<void> {
  if (!(await hasPermission(userId, moduleId, action))) forbidden();
}

function auditId() {
  return `a-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Record one sensitive admin action (factory approval/rejection, a price or
 * status change, an employee permission edit, …) — who did it, to which
 * record, and when. Best-effort: a logging failure must never fail the
 * actual mutation, so callers fire-and-forget this (`void logAudit(...)`)
 * rather than awaiting it inline with the write it is logging.
 */
export async function logAudit(entry: {
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  detail?: Record<string, unknown>;
}): Promise<void> {
  try {
    const sql = await getSql();
    await sql`insert into audit_log (id, actor_user_id, action, entity_type, entity_id, detail)
      values (${auditId()}, ${entry.actorUserId}, ${entry.action}, ${entry.entityType}, ${entry.entityId}, ${JSON.stringify(entry.detail ?? {})}::jsonb)`;
  } catch (err) {
    console.error("[audit] failed to write audit log entry", err);
  }
}
