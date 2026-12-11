/**
 * Server-side data access for marketing campaigns — the real-database
 * replacement for the old client-only `usePlatform.campaigns` Zustand
 * slice. Schema: migrations/0006_platform_tables.sql. Admin-only, same
 * pattern as factories.functions.ts.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { logAudit, requirePermission } from "@/lib/rbac";

export type CampaignStatus = "planned" | "running" | "done";
export type Campaign = {
  id: string;
  name: string;
  area: string;
  budget: number;
  status: CampaignStatus;
  note: string;
};

type CampaignRow = {
  id: string;
  name: string;
  area: string;
  budget: string;
  status: CampaignStatus;
  note: string;
};

function toCampaign(row: CampaignRow): Campaign {
  return { id: row.id, name: row.name, area: row.area, budget: Number(row.budget), status: row.status, note: row.note };
}

function nid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export const listCampaigns = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requirePermission(context.userId, "campaigns", "view");
    const sql = await getSql();
    const rows = await sql<CampaignRow>`select * from campaign order by created_at desc`;
    return { campaigns: rows.map(toCampaign) };
  });

const campaignDraft = z.object({
  name: z.string().min(1),
  area: z.string().optional(),
  budget: z.number().nonnegative(),
  note: z.string().optional(),
});

export const addCampaign = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => campaignDraft.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "campaigns", "add");
    const sql = await getSql();
    const id = nid("c");
    await sql`insert into campaign (id, name, area, budget, note)
      values (${id}, ${data.name.trim()}, ${data.area ?? ""}, ${data.budget}, ${data.note ?? ""})`;
    void logAudit({ actorUserId: context.userId, action: "campaign.add", entityType: "campaign", entityId: id, detail: { name: data.name } });
    return { id };
  });

const statusInput = z.object({ id: z.string(), status: z.enum(["planned", "running", "done"]) });
export const setCampaignStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => statusInput.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "campaigns", "approve");
    const sql = await getSql();
    await sql`update campaign set status = ${data.status}, updated_at = now() where id = ${data.id}`;
    void logAudit({ actorUserId: context.userId, action: "campaign.set_status", entityType: "campaign", entityId: data.id, detail: { status: data.status } });
    return { ok: true };
  });
