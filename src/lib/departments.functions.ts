/**
 * Server-side data access for internal departments — the real-database
 * replacement for the old client-only `usePlatform.departments` Zustand
 * slice. Schema: migrations/0006_platform_tables.sql. Admin-only.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { logAudit, requirePermission } from "@/lib/rbac";

export type Department = { id: string; name: string; duty: string };

type DepartmentRow = { id: string; name: string; duty: string };

function toDepartment(row: DepartmentRow): Department {
  return { id: row.id, name: row.name, duty: row.duty };
}

function nid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export const listDepartments = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requirePermission(context.userId, "departments", "view");
    const sql = await getSql();
    const rows = await sql<DepartmentRow>`select * from department order by created_at`;
    return { departments: rows.map(toDepartment) };
  });

const departmentDraft = z.object({ name: z.string().min(1), duty: z.string().optional() });

export const addDepartment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => departmentDraft.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "departments", "add");
    const sql = await getSql();
    const id = nid("d");
    await sql`insert into department (id, name, duty) values (${id}, ${data.name.trim()}, ${data.duty ?? ""})`;
    void logAudit({ actorUserId: context.userId, action: "department.add", entityType: "department", entityId: id, detail: { name: data.name } });
    return { id };
  });
