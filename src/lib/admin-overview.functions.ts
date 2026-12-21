/**
 * One aggregate-counts server fn for the admin overview dashboard
 * (src/routes/admin/index.tsx), instead of fetching six entire tables
 * client-side just to read their `.length`/`.filter(...).length`.
 *
 * Why this exists: Phase 13 added open-disputes / new-consultations /
 * active-campaigns / active-employees / visits / pending-quality counts to
 * the dashboard, each via its own full-list query (listDisputes,
 * listConsultations, listVisits, listInspections, listCampaigns,
 * listEmployees) — six separate `_serverFn` round trips fired in parallel
 * on every single visit to `/admin`, on top of the page's other two list
 * fetches (factories, orders) and the finance summary. On Vercel's Hobby
 * plan a burst of concurrent requests like that doesn't necessarily land
 * on the same warm Lambda instance; several can each cold-start their own
 * Postgres connection, which is the actual "ليه بطيئة؟" — not a slow
 * query, a parallel cold-start pile-up. This collapses those six into one
 * request (and one DB round trip, via subqueries), cutting the page from
 * nine parallel server calls down to four.
 */
import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { requirePermission } from "@/lib/rbac";

export type OverviewCounts = {
  openDisputes: number;
  newConsultations: number;
  totalVisits: number;
  pendingQualityCount: number;
  activeCampaigns: number;
  activeEmployees: number;
};

type OverviewCountsRow = {
  open_disputes: number;
  new_consultations: number;
  total_visits: number;
  pending_quality_count: number;
  active_campaigns: number;
  active_employees: number;
};

/** Gated on "overview"/"view" (same as the dashboard's own `Gate`) since it
 * only ever returns counts, never the underlying records — a viewer who
 * can see the dashboard at all may see these totals. */
export const getOverviewCounts = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requirePermission(context.userId, "overview", "view");
    const sql = await getSql();
    const [row] = await sql<OverviewCountsRow>`
      select
        (select count(*)::int from order_dispute where status = 'open') as open_disputes,
        (select count(*)::int from consultation where status = 'new') as new_consultations,
        (select count(*)::int from field_visit) as total_visits,
        (select count(*)::int from inspection where result = 'pending') as pending_quality_count,
        (select count(*)::int from campaign where status = 'running') as active_campaigns,
        (select count(*)::int from employee where active) as active_employees
    `;
    const counts: OverviewCounts = {
      openDisputes: row?.open_disputes ?? 0,
      newConsultations: row?.new_consultations ?? 0,
      totalVisits: row?.total_visits ?? 0,
      pendingQualityCount: row?.pending_quality_count ?? 0,
      activeCampaigns: row?.active_campaigns ?? 0,
      activeEmployees: row?.active_employees ?? 0,
    };
    return counts;
  });
