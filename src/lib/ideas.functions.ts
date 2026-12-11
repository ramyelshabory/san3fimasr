/**
 * Server-side data access for ready-made product ideas (for capital
 * owners) — the real-database replacement for the old client-only
 * `usePlatform.ideas` Zustand slice. Schema:
 * migrations/0006_platform_tables.sql. Admin-only.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { logAudit, requirePermission } from "@/lib/rbac";

export type Idea = { id: string; title: string; audience: string; margin: string; note: string };

type IdeaRow = { id: string; title: string; audience: string; margin: string; note: string };

function toIdea(row: IdeaRow): Idea {
  return { id: row.id, title: row.title, audience: row.audience, margin: row.margin, note: row.note };
}

function nid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export const listIdeas = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requirePermission(context.userId, "products", "view");
    const sql = await getSql();
    const rows = await sql<IdeaRow>`select * from idea order by created_at desc`;
    return { ideas: rows.map(toIdea) };
  });

const ideaDraft = z.object({
  title: z.string().min(1),
  audience: z.string().optional(),
  margin: z.string().optional(),
  note: z.string().optional(),
});

export const addIdea = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => ideaDraft.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "products", "add");
    const sql = await getSql();
    const id = nid("i");
    await sql`insert into idea (id, title, audience, margin, note)
      values (${id}, ${data.title.trim()}, ${data.audience ?? ""}, ${data.margin ?? ""}, ${data.note ?? ""})`;
    void logAudit({ actorUserId: context.userId, action: "idea.add", entityType: "idea", entityId: id, detail: { title: data.title } });
    return { id };
  });
