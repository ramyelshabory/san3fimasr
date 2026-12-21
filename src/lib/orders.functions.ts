/**
 * Server-side data access for buyer orders/offers — the real-database
 * replacement for the old client-only `usePlatform.orders` Zustand slice.
 * Schema: migrations/0005_orders.sql.
 *
 * `createOrder` is deliberately PUBLIC (no `authMiddleware`): the order
 * form on `/directory/$factoryId` is anonymous by design, matching how it
 * already worked — a buyer never had to sign in to send an order. This is
 * also the bug this migration fixes: before this, `addOrder` only wrote to
 * the buyer's own browser's localStorage, so the admin team never actually
 * received anything a visitor submitted. Reading the list and changing an
 * order's status remain admin-only, same boundary as factories.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { logAudit, requirePermission } from "@/lib/rbac";
import { recordOrderCompletionCommission } from "@/lib/finance.functions";

export type OrderStatus =
  | "new"
  | "reviewing"
  | "accepted"
  | "in_production"
  | "shipped"
  | "completed"
  | "declined"
  | "cancelled"
  | "disputed";
export type OrderMode = "listed" | "offer";

/**
 * The real lifecycle (Phase 11): which statuses a given order may move to
 * next. Enforced here, not just in the UI, since `setOrderStatus` is the
 * one place every status change goes through (admin dashboard today;
 * `openDispute`/`resolveDispute` in disputes.functions.ts reuse this same
 * table but write `disputed`/the resolved-to status directly, intentionally
 * bypassing this map — a dispute is the escape hatch *for* the lifecycle,
 * not another path through it).
 */
export const ORDER_STATUSES: OrderStatus[] = [
  "new",
  "reviewing",
  "accepted",
  "in_production",
  "shipped",
  "completed",
  "declined",
  "cancelled",
  "disputed",
];

const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  new: ["reviewing", "declined", "cancelled"],
  reviewing: ["accepted", "declined", "cancelled"],
  accepted: ["in_production", "cancelled", "disputed"],
  in_production: ["shipped", "disputed"],
  shipped: ["completed", "disputed"],
  completed: ["disputed"],
  disputed: ["reviewing", "in_production", "shipped", "completed", "cancelled", "declined"],
  declined: [],
  cancelled: [],
};

export function allowedNextStatuses(current: OrderStatus): OrderStatus[] {
  return ALLOWED_TRANSITIONS[current] ?? [];
}

/**
 * Shared by `setOrderStatus` (admin) and disputes.functions.ts (buyer-raised
 * disputes, admin resolutions) — every status change goes through here so
 * the history table is never missed. Does not itself check the transition
 * is legal; callers that must enforce the lifecycle (`setOrderStatus`) check
 * `allowedNextStatuses` before calling this.
 */
export async function applyOrderStatus(args: {
  orderId: string;
  from: OrderStatus;
  to: OrderStatus;
  actorUserId: string | null;
  note?: string;
}): Promise<void> {
  const sql = await getSql();
  await sql`update "order" set status = ${args.to}, updated_at = now() where id = ${args.orderId}`;
  await sql`
    insert into order_status_history (id, order_id, from_status, to_status, actor_user_id, note)
    values (${nid("osh")}, ${args.orderId}, ${args.from}, ${args.to}, ${args.actorUserId}, ${args.note ?? ""})
  `;
  // Phase 12: freeze the platform's commission on this order the moment it
  // actually completes, at whatever rate applies today.
  if (args.to === "completed") {
    await recordOrderCompletionCommission(args.orderId);
  }
}

export type Order = {
  id: string;
  factoryId: string;
  factoryName: string;
  productName: string;
  quantity: number;
  mode: OrderMode;
  unitPrice: number;
  buyerName: string;
  phone: string;
  note: string;
  status: OrderStatus;
  /** Set once an order reaches `completed` — see `applyOrderStatus`. Never
   * present on a fresh order draft (hence optional, not just nullable), so
   * existing `Omit<Order, "id" | "status">` create-order call sites don't
   * need to pass it. */
  commissionAmount?: number | null;
};

type OrderRow = {
  id: string;
  factory_id: string;
  factory_name: string;
  product_name: string;
  quantity: number;
  mode: OrderMode;
  unit_price: string;
  buyer_name: string;
  phone: string;
  note: string;
  status: OrderStatus;
  commission_amount: string | null;
};

function toOrder(row: OrderRow): Order {
  return {
    id: row.id,
    factoryId: row.factory_id,
    factoryName: row.factory_name,
    productName: row.product_name,
    quantity: row.quantity,
    mode: row.mode,
    unitPrice: Number(row.unit_price),
    buyerName: row.buyer_name,
    phone: row.phone,
    note: row.note,
    status: row.status,
    commissionAmount: row.commission_amount == null ? null : Number(row.commission_amount),
  };
}

function nid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Admin: every order, newest first. Requires the `admin` role. */
export const listOrders = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requirePermission(context.userId, "orders", "view");
    const sql = await getSql();
    const rows = await sql<OrderRow>`select * from "order" order by created_at desc`;
    return { orders: rows.map(toOrder) };
  });

const orderDraft = z.object({
  factoryId: z.string().min(1),
  factoryName: z.string().min(1),
  productName: z.string().min(1),
  quantity: z.number().positive(),
  mode: z.enum(["listed", "offer"]),
  unitPrice: z.number().positive(),
  buyerName: z.string().min(1),
  phone: z.string().min(1),
  note: z.string().optional(),
});

/** Public: anyone may submit an order/offer — no session required. */
export const createOrder = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => orderDraft.parse(input))
  .handler(async ({ data }) => {
    const sql = await getSql();
    const id = nid("o");
    await sql`
      insert into "order" (id, factory_id, factory_name, product_name, quantity, mode, unit_price, buyer_name, phone, note)
      values (
        ${id}, ${data.factoryId}, ${data.factoryName}, ${data.productName}, ${data.quantity},
        ${data.mode}, ${data.unitPrice}, ${data.buyerName}, ${data.phone}, ${data.note ?? ""}
      )`;
    return { id };
  });

const statusInput = z.object({
  id: z.string(),
  status: z.enum([
    "new",
    "reviewing",
    "accepted",
    "in_production",
    "shipped",
    "completed",
    "declined",
    "cancelled",
    "disputed",
  ]),
});

/**
 * Admin: move an order to a new status. Phase 11 — unlike before, this now
 * enforces the lifecycle (`allowedNextStatuses`): an order can only move to
 * a status its CURRENT status actually allows next, e.g. a `declined` order
 * can no longer be bounced straight to `shipped`. Every change is recorded
 * in `order_status_history` via `applyOrderStatus`.
 */
export const setOrderStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => statusInput.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "orders", "approve");
    const sql = await getSql();
    const rows = await sql<{ status: OrderStatus }>`select status from "order" where id = ${data.id}`;
    const current = rows[0]?.status;
    if (!current) {
      const err = new Error("الطلب غير موجود") as Error & { status: number };
      err.status = 404;
      throw err;
    }
    if (!allowedNextStatuses(current).includes(data.status)) {
      const err = new Error("مينفعش تنقل الطلب لهذه الحالة من حالته الحالية") as Error & {
        status: number;
      };
      err.status = 400;
      throw err;
    }
    await applyOrderStatus({
      orderId: data.id,
      from: current,
      to: data.status,
      actorUserId: context.userId,
    });
    void logAudit({
      actorUserId: context.userId,
      action: "order.set_status",
      entityType: "order",
      entityId: data.id,
      detail: { from: current, to: data.status },
    });
    return { ok: true };
  });

export type OrderStatusHistoryEntry = {
  id: string;
  fromStatus: OrderStatus;
  toStatus: OrderStatus;
  actorUserId: string | null;
  note: string;
  createdAt: string;
};

/** Admin: full status-change history for one order, oldest first. */
export const getOrderStatusHistory = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => z.object({ orderId: z.string() }).parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "orders", "view");
    const sql = await getSql();
    const rows = await sql<{
      id: string;
      from_status: OrderStatus;
      to_status: OrderStatus;
      actor_user_id: string | null;
      note: string;
      created_at: string;
    }>`
      select id, from_status, to_status, actor_user_id, note, created_at
      from order_status_history where order_id = ${data.orderId} order by created_at asc
    `;
    const history: OrderStatusHistoryEntry[] = rows.map((row) => ({
      id: row.id,
      fromStatus: row.from_status,
      toStatus: row.to_status,
      actorUserId: row.actor_user_id,
      note: row.note,
      createdAt: row.created_at,
    }));
    return { history };
  });
