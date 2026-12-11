/**
 * Server-side data access for quality-inspection notes/history — the
 * real-database replacement for the old client-only
 * `usePlatform.inspections` Zustand slice. Schema:
 * migrations/0006_platform_tables.sql. Admin-only.
 *
 * Distinct from `factory.status` (approve/reject, in factories.functions.ts)
 * and `factory.quality_code` (issued on approval) — this table is the
 * inspector's running notes/history, which the old store also only ever
 * kept in one browser.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { logAudit, requirePermission } from "@/lib/rbac";

export type InspectionResult = "pending" | "pass" | "fail";
export type Inspection = {
  id: string;
  factoryId: string;
  factoryName: string;
  result: InspectionResult;
  note: string;
};

type InspectionRow = { id: string; factory_id: string | null; factory_name: string; result: InspectionResult; note: string };

function toInspection(row: InspectionRow): Inspection {
  return { id: row.id, factoryId: row.factory_id ?? "", factoryName: row.factory_name, result: row.result, note: row.note };
}

function nid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export const listInspections = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requirePermission(context.userId, "quality", "view");
    const sql = await getSql();
    const rows = await sql<InspectionRow>`select * from inspection order by created_at desc`;
    return { inspections: rows.map(toInspection) };
  });

const inspectionDraft = z.object({
  factoryId: z.string().optional(),
  factoryName: z.string().min(1),
  result: z.enum(["pending", "pass", "fail"]).optional(),
  note: z.string().optional(),
});

export const addInspection = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => inspectionDraft.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "quality", "add");
    const sql = await getSql();
    const id = nid("q");
    await sql`insert into inspection (id, factory_id, factory_name, result, note)
      values (${id}, ${data.factoryId || null}, ${data.factoryName.trim()}, ${data.result ?? "pending"}, ${data.note ?? ""})`;
    void logAudit({ actorUserId: context.userId, action: "inspection.add", entityType: "inspection", entityId: id, detail: { factoryName: data.factoryName } });
    return { id };
  });

const resultInput = z.object({ id: z.string(), result: z.enum(["pending", "pass", "fail"]) });
export const setInspectionResult = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => resultInput.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "quality", "approve");
    const sql = await getSql();
    await sql`update inspection set result = ${data.result}, updated_at = now() where id = ${data.id}`;
    void logAudit({ actorUserId: context.userId, action: "inspection.set_result", entityType: "inspection", entityId: data.id, detail: { result: data.result } });
    return { ok: true };
  });
