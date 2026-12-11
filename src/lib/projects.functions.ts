/**
 * Server-side data access for internal projects (study → contract →
 * production → delivered) — the real-database replacement for the old
 * client-only `usePlatform.projects` Zustand slice. Schema:
 * migrations/0006_platform_tables.sql. Admin-only.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { logAudit, requirePermission } from "@/lib/rbac";

export type ProjectStage = "study" | "contract" | "production" | "delivered";
export type Project = { id: string; name: string; client: string; factoryName: string; stage: ProjectStage; note: string };

type ProjectRow = { id: string; name: string; client: string; factory_name: string; stage: ProjectStage; note: string };

function toProject(row: ProjectRow): Project {
  return { id: row.id, name: row.name, client: row.client, factoryName: row.factory_name, stage: row.stage, note: row.note };
}

function nid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export const listProjects = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requirePermission(context.userId, "projects", "view");
    const sql = await getSql();
    const rows = await sql<ProjectRow>`select * from project order by created_at desc`;
    return { projects: rows.map(toProject) };
  });

const projectDraft = z.object({
  name: z.string().min(1),
  client: z.string().optional(),
  factoryName: z.string().optional(),
  note: z.string().optional(),
});

export const addProject = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => projectDraft.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "projects", "add");
    const sql = await getSql();
    const id = nid("p");
    await sql`insert into project (id, name, client, factory_name, note)
      values (${id}, ${data.name.trim()}, ${data.client ?? ""}, ${data.factoryName ?? ""}, ${data.note ?? ""})`;
    void logAudit({ actorUserId: context.userId, action: "project.add", entityType: "project", entityId: id, detail: { name: data.name } });
    return { id };
  });

const stageInput = z.object({ id: z.string(), stage: z.enum(["study", "contract", "production", "delivered"]) });
export const setProjectStage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => stageInput.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "projects", "approve");
    const sql = await getSql();
    await sql`update project set stage = ${data.stage}, updated_at = now() where id = ${data.id}`;
    void logAudit({ actorUserId: context.userId, action: "project.set_stage", entityType: "project", entityId: data.id, detail: { stage: data.stage } });
    return { ok: true };
  });
