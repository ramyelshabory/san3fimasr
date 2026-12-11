/**
 * Server-side data access for the admin's employee roster and their
 * dashboard-module permissions — the real-database replacement for the
 * `employees`/`togglePermission` slice of the old `usePlatform` Zustand
 * store (localStorage, so the roster only ever existed in one browser).
 * Schema: migrations/0004_rbac.sql.
 *
 * Every call here requires a verified session AND the `admin` role (see
 * `requireAdmin`), checked on the SERVER — same pattern as
 * factories.functions.ts. Note: an "employee" here is an admin-managed staff
 * *profile* with a set of module permissions, not a separate login account
 * — the real security boundary for /admin/* and every mutating call in
 * this app is, and remains, the real `admin` role check itself.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { logAudit, requireAdmin } from "@/lib/rbac";

export type Employee = {
  id: string;
  name: string;
  role: string;
  phone: string;
  permissions: string[];
  email: string;
  roleId: string | null;
  roleName: string | null;
  active: boolean;
  linked: boolean;
};

export type Role = { id: string; name: string; permissions: Record<string, string[]> };

type EmployeeRow = {
  id: string;
  name: string;
  role: string;
  phone: string;
  permissions: unknown;
  email: string;
  role_id: string | null;
  role_name: string | null;
  active: boolean;
  account_user_id: string | null;
};

function toEmployee(row: EmployeeRow): Employee {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    phone: row.phone,
    permissions: Array.isArray(row.permissions) ? (row.permissions as string[]) : [],
    email: row.email,
    roleId: row.role_id,
    roleName: row.role_name,
    active: row.active,
    linked: Boolean(row.account_user_id),
  };
}

function nid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export const listEmployees = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requireAdmin(context.userId);
    const sql = await getSql();
    const rows = await sql<EmployeeRow>`
      select e.id, e.name, e.role, e.phone, e.permissions, e.email, e.role_id,
        r.name as role_name, e.active, e.account_user_id
      from employee e
      left join role r on r.id = e.role_id
      order by e.created_at
    `;
    return { employees: rows.map(toEmployee) };
  });

/** Admin-only: the named roles a team member can be assigned (migrations/0009). */
export const listRoles = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requireAdmin(context.userId);
    const sql = await getSql();
    const rows = await sql<{ id: string; name: string; permissions: unknown }>`
      select id, name, permissions from role order by name
    `;
    return { roles: rows.map((r) => ({ id: r.id, name: r.name, permissions: r.permissions as Record<string, string[]> })) };
  });

/** Admin-only: one employee's own recent actions from the shared audit log. */
export const listEmployeeActivity = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => z.object({ employeeId: z.string() }).parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    const sql = await getSql();
    const emp = await sql<{ account_user_id: string | null }>`select account_user_id from employee where id = ${data.employeeId}`;
    const accountUserId = emp[0]?.account_user_id;
    if (!accountUserId) return { entries: [] as { action: string; entityType: string; entityId: string; createdAt: string }[] };
    const rows = await sql<{ action: string; entity_type: string; entity_id: string; created_at: string }>`
      select action, entity_type, entity_id, created_at from audit_log
      where actor_user_id = ${accountUserId} order by created_at desc limit 50
    `;
    return {
      entries: rows.map((r) => ({ action: r.action, entityType: r.entity_type, entityId: r.entity_id, createdAt: r.created_at })),
    };
  });

const employeeDraft = z.object({
  name: z.string().min(1),
  role: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  roleId: z.string().optional(),
  permissions: z.array(z.string()).optional(),
});

export const addEmployee = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => employeeDraft.parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    const sql = await getSql();
    const id = nid("e");
    await sql`insert into employee (id, name, role, phone, email, role_id, permissions)
      values (
        ${id}, ${data.name.trim()}, ${data.role ?? ""}, ${data.phone ?? ""}, ${(data.email ?? "").trim().toLowerCase()},
        ${data.roleId ?? null}, ${JSON.stringify(data.permissions ?? [])}::jsonb
      )`;
    void logAudit({
      actorUserId: context.userId,
      action: "employee.add",
      entityType: "employee",
      entityId: id,
      detail: { name: data.name.trim() },
    });
    return { id };
  });

const employeePatch = z.object({
  id: z.string(),
  patch: z.object({
    email: z.string().optional(),
    phone: z.string().optional(),
    roleId: z.string().nullable().optional(),
    active: z.boolean().optional(),
  }),
});

/**
 * Edits an employee's email / phone / assigned role / active flag —
 * `active = false` immediately revokes `requirePermission` access for
 * whichever account is linked to this row, without deleting the roster
 * entry or its audit-log history.
 */
export const updateEmployee = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => employeePatch.parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    const sql = await getSql();
    const p = data.patch;
    await sql`
      update employee set
        email = coalesce(${p.email !== undefined ? p.email.trim().toLowerCase() : null}, email),
        phone = coalesce(${p.phone ?? null}, phone),
        active = coalesce(${p.active ?? null}, active),
        updated_at = now()
      where id = ${data.id}`;
    if (p.roleId !== undefined) {
      // A separate statement (rather than folding into the coalesce() above)
      // because `null` here is a real, meaningful value — "unassign this
      // employee's role" — not "leave it unchanged" the way coalesce treats it.
      await sql`update employee set role_id = ${p.roleId}, updated_at = now() where id = ${data.id}`;
    }
    void logAudit({
      actorUserId: context.userId,
      action: "employee.update",
      entityType: "employee",
      entityId: data.id,
      detail: p,
    });
    return { ok: true };
  });

const permissionToggle = z.object({ id: z.string(), moduleId: z.string() });

/** Toggles one module id in an employee's `permissions` array, server-side. */
export const toggleEmployeePermission = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => permissionToggle.parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    const sql = await getSql();
    const rows = await sql<{ permissions: unknown }>`select permissions from employee where id = ${data.id}`;
    if (!rows.length) throw new Error("not found");
    const current: string[] = Array.isArray(rows[0].permissions) ? (rows[0].permissions as string[]) : [];
    const has = current.includes(data.moduleId);
    const next = has ? current.filter((item) => item !== data.moduleId) : [...current, data.moduleId];
    await sql`update employee set permissions = ${JSON.stringify(next)}::jsonb, updated_at = now() where id = ${data.id}`;
    void logAudit({
      actorUserId: context.userId,
      action: "employee.toggle_permission",
      entityType: "employee",
      entityId: data.id,
      detail: { moduleId: data.moduleId, granted: !has },
    });
    return { ok: true, permissions: next };
  });

export const removeEmployee = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => z.object({ id: z.string() }).parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    const sql = await getSql();
    await sql`delete from employee where id = ${data.id}`;
    void logAudit({
      actorUserId: context.userId,
      action: "employee.remove",
      entityType: "employee",
      entityId: data.id,
    });
    return { ok: true };
  });
