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
