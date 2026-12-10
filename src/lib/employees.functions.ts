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
};

type EmployeeRow = {
  id: string;
  name: string;
  role: string;
  phone: string;
  permissions: unknown;
};

function toEmployee(row: EmployeeRow): Employee {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    phone: row.phone,
    permissions: Array.isArray(row.permissions) ? (row.permissions as string[]) : [],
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
    const rows = await sql<EmployeeRow>`select id, name, role, phone, permissions from employee order by created_at`;
    return { employees: rows.map(toEmployee) };
  });

const employeeDraft = z.object({
  name: z.string().min(1),
  role: z.string().optional(),
  phone: z.string().optional(),
  permissions: z.array(z.string()).optional(),
});

export const addEmployee = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => employeeDraft.parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    const sql = await getSql();
    const id = nid("e");
    await sql`insert into employee (id, name, role, phone, permissions)
      values (${id}, ${data.name.trim()}, ${data.role ?? ""}, ${data.phone ?? ""}, ${JSON.stringify(data.permissions ?? [])}::jsonb)`;
    void logAudit({
      actorUserId: context.userId,
      action: "employee.add",
      entityType: "employee",
      entityId: id,
      detail: { name: data.name.trim() },
    });
    return { id };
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
