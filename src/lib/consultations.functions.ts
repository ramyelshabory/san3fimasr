/**
 * Server-side data access for investor-consultation requests — the
 * real-database replacement for the old client-only
 * `usePlatform.consultations` Zustand slice. Schema:
 * migrations/0006_platform_tables.sql.
 *
 * `createConsultation` is deliberately PUBLIC (no `authMiddleware`): the
 * form on `/consult` is anonymous by design, matching how it already
 * worked. This is also the bug this migration fixes — and the most
 * important one of this batch: before this, `addConsultation` only wrote
 * to the visitor's own browser's localStorage, so a real capital owner's
 * consultation request never actually reached the admin team at all.
 * Reading the list and changing a request's status remain admin-only.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { logAudit, requirePermission } from "@/lib/rbac";

export type ConsultStatus = "new" | "in_progress" | "done";
export type Consultation = {
  id: string;
  name: string;
  phone: string;
  capital: string;
  idea: string;
  target: string;
  status: ConsultStatus;
};

type ConsultationRow = { id: string; name: string; phone: string; capital: string; idea: string; target: string; status: ConsultStatus };

function toConsultation(row: ConsultationRow): Consultation {
  return { id: row.id, name: row.name, phone: row.phone, capital: row.capital, idea: row.idea, target: row.target, status: row.status };
}

function nid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Admin: every consultation request, newest first. Requires the `admin` role. */
export const listConsultations = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requirePermission(context.userId, "consultations", "view");
    const sql = await getSql();
    const rows = await sql<ConsultationRow>`select * from consultation order by created_at desc`;
    return { consultations: rows.map(toConsultation) };
  });

const consultationDraft = z.object({
  name: z.string().min(1),
  phone: z.string().optional(),
  capital: z.string().optional(),
  idea: z.string().optional(),
  target: z.string().optional(),
});

/** Public: anyone may submit a consultation request — no session required. */
export const createConsultation = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => consultationDraft.parse(input))
  .handler(async ({ data }) => {
    const sql = await getSql();
    const id = nid("k");
    await sql`insert into consultation (id, name, phone, capital, idea, target)
      values (${id}, ${data.name.trim()}, ${data.phone ?? ""}, ${data.capital ?? ""}, ${data.idea ?? ""}, ${data.target ?? ""})`;
    return { id };
  });

const statusInput = z.object({ id: z.string(), status: z.enum(["new", "in_progress", "done"]) });
export const setConsultationStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => statusInput.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "consultations", "approve");
    const sql = await getSql();
    await sql`update consultation set status = ${data.status}, updated_at = now() where id = ${data.id}`;
    void logAudit({ actorUserId: context.userId, action: "consultation.set_status", entityType: "consultation", entityId: data.id, detail: { status: data.status } });
    return { ok: true };
  });
