/**
 * Server-side data access for ground-marketing team visits — the
 * real-database replacement for the old client-only `usePlatform.visits`
 * Zustand slice. Schema: migrations/0006_platform_tables.sql. Admin-only.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { logAudit, requirePermission } from "@/lib/rbac";

export type Visit = { id: string; factoryName: string; agent: string; area: string; result: string; note: string };

type VisitRow = { id: string; factory_name: string; agent: string; area: string; result: string; note: string };

function toVisit(row: VisitRow): Visit {
  return { id: row.id, factoryName: row.factory_name, agent: row.agent, area: row.area, result: row.result, note: row.note };
}

function nid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export const listVisits = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requirePermission(context.userId, "field", "view");
    const sql = await getSql();
    const rows = await sql<VisitRow>`select * from field_visit order by created_at desc`;
    return { visits: rows.map(toVisit) };
  });

const visitDraft = z.object({
  factoryName: z.string().min(1),
  agent: z.string().optional(),
  area: z.string().optional(),
  result: z.string().optional(),
  note: z.string().optional(),
});

export const addVisit = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => visitDraft.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "field", "add");
    const sql = await getSql();
    const id = nid("v");
    await sql`insert into field_visit (id, factory_name, agent, area, result, note)
      values (${id}, ${data.factoryName.trim()}, ${data.agent ?? ""}, ${data.area ?? ""}, ${data.result ?? ""}, ${data.note ?? ""})`;
    void logAudit({ actorUserId: context.userId, action: "visit.add", entityType: "visit", entityId: id, detail: { factoryName: data.factoryName } });
    return { id };
  });
