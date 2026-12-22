/**
 * Server-side data access for order disputes (Phase 11).
 * Schema: migrations/0010_order_lifecycle_disputes.sql.
 *
 * Buyers remain anonymous by design (migrations/0005_orders.sql) — there is
 * no buyer login anywhere in the app — so a dispute is opened and tracked
 * the same way an order already is: the order id plus the phone number it
 * was placed with. `trackOrder`/`openDispute` are deliberately PUBLIC (no
 * `authMiddleware`), matching `createOrder`, but both require the caller to
 * already know the order id AND the exact phone number on it — a mismatch
 * returns the same generic "not found" either way, so the endpoints can't
 * be used to enumerate orders or leak another buyer's details.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { logAudit, requirePermission } from "@/lib/rbac";
import { applyOrderStatus, type OrderStatus } from "@/lib/orders.functions";

export type DisputeStatus = "open" | "resolved" | "rejected";

export type Dispute = {
  id: string;
  orderId: string;
  buyerPhone: string;
  reason: string;
  status: DisputeStatus;
  resolutionNote: string;
  createdAt: string;
  resolvedAt: string | null;
};

type DisputeRow = {
  id: string;
  order_id: string;
  buyer_phone: string;
  reason: string;
  status: DisputeStatus;
  resolution_note: string;
  created_at: string;
  resolved_at: string | null;
};

function toDispute(row: DisputeRow): Dispute {
  return {
    id: row.id,
    orderId: row.order_id,
    buyerPhone: row.buyer_phone,
    reason: row.reason,
    status: row.status,
    resolutionNote: row.resolution_note,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
  };
}

function nid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Statuses an order must be in before a buyer may raise a dispute on it. */
const DISPUTABLE_STATUSES: OrderStatus[] = ["accepted", "in_production", "shipped", "completed"];

function notFound(): never {
  const err = new Error("مفيش طلب بهذا الرقم وبهذا التليفون") as Error & { status: number };
  err.status = 404;
  throw err;
}

type OrderLookupRow = { id: string; phone: string; status: OrderStatus };

async function findOrderForBuyer(orderId: string, phone: string): Promise<OrderLookupRow> {
  const sql = await getSql();
  const rows = await sql<OrderLookupRow>`
    select id, phone, status from "order" where id = ${orderId}
  `;
  const order = rows[0];
  // Phone match is intentionally the same generic "not found" as a missing
  // order id — never reveal which half was wrong.
  if (!order || order.phone.trim() !== phone.trim()) notFound();
  return order;
}

const trackInput = z.object({ orderId: z.string().min(1), phone: z.string().min(1) });

/**
 * Public: a buyer looks up their own order by id + the phone it was placed
 * with. Returns the order's current status, its status history, and any
 * dispute on it — everything the `/track-order` page needs, no session.
 */
export const trackOrder = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => trackInput.parse(input))
  .handler(async ({ data }) => {
    const order = await findOrderForBuyer(data.orderId, data.phone);
    const sql = await getSql();
    const [full] = await sql<{
      id: string;
      factory_name: string;
      product_name: string;
      quantity: number;
      unit_price: string;
      status: OrderStatus;
      created_at: string;
    }>`
      select id, factory_name, product_name, quantity, unit_price, status, created_at
      from "order" where id = ${order.id}
    `;
    const historyRows = await sql<{
      from_status: OrderStatus;
      to_status: OrderStatus;
      note: string;
      created_at: string;
    }>`
      select from_status, to_status, note, created_at from order_status_history
      where order_id = ${order.id} order by created_at asc
    `;
    const disputeRows = await sql<DisputeRow>`
      select * from order_dispute where order_id = ${order.id} order by created_at desc limit 1
    `;
    return {
      order: {
        id: full.id,
        factoryName: full.factory_name,
        productName: full.product_name,
        quantity: full.quantity,
        unitPrice: Number(full.unit_price),
        status: full.status,
        createdAt: full.created_at,
      },
      history: historyRows.map((row) => ({
        fromStatus: row.from_status,
        toStatus: row.to_status,
        note: row.note,
        createdAt: row.created_at,
      })),
      dispute: disputeRows[0] ? toDispute(disputeRows[0]) : null,
      canOpenDispute:
        DISPUTABLE_STATUSES.includes(full.status) &&
        !disputeRows.some((row) => row.status === "open"),
    };
  });

const openDisputeInput = z.object({
  orderId: z.string().min(1),
  phone: z.string().min(1),
  reason: z.string().min(5, "اكتب تفاصيل كافية عن المشكلة (٥ حروف على الأقل)"),
});

/** Public: the buyer opens a dispute on their own order (id + phone). */
export const openDispute = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => openDisputeInput.parse(input))
  .handler(async ({ data }) => {
    const order = await findOrderForBuyer(data.orderId, data.phone);
    if (!DISPUTABLE_STATUSES.includes(order.status)) {
      const err = new Error("مينفعش تفتح نزاع على الطلب في حالته الحالية") as Error & {
        status: number;
      };
      err.status = 400;
      throw err;
    }
    const sql = await getSql();
    const openOnes = await sql<{ id: string }>`
      select id from order_dispute where order_id = ${order.id} and status = 'open'
    `;
    if (openOnes.length > 0) {
      const err = new Error("فيه نزاع مفتوح بالفعل على الطلب ده") as Error & { status: number };
      err.status = 400;
      throw err;
    }
    const id = nid("d");
    await sql`
      insert into order_dispute (id, order_id, buyer_phone, reason)
      values (${id}, ${order.id}, ${data.phone}, ${data.reason})
    `;
    await applyOrderStatus({
      orderId: order.id,
      from: order.status,
      to: "disputed",
      actorUserId: null,
      note: `فتح العميل نزاع: ${data.reason}`,
    });
    return { id };
  });

/** Admin: every dispute, open ones first then newest. Requires `disputes`/`view`. */
export const listDisputes = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requirePermission(context.userId, "disputes", "view");
    const sql = await getSql();
    const rows = await sql<DisputeRow>`
      select * from order_dispute order by (status = 'open') desc, created_at desc
    `;
    return { disputes: rows.map(toDispute) };
  });

const resolveInput = z.object({
  id: z.string().min(1),
  outcome: z.enum(["resolved", "rejected"]),
  resolutionNote: z.string().min(1, "اكتب ملاحظة القرار"),
  nextOrderStatus: z.enum([
    "reviewing",
    "in_production",
    "shipped",
    "completed",
    "cancelled",
    "declined",
  ]),
});

/**
 * Admin: close a dispute (resolved/rejected) with a note, and move the order
 * out of `disputed` into whichever status the admin decides fits (e.g. back
 * to `in_production` after a redo, or `cancelled` with a refund). Requires
 * `disputes`/`approve`.
 */
export const resolveDispute = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => resolveInput.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "disputes", "approve");
    const sql = await getSql();
    const rows = await sql<DisputeRow>`select * from order_dispute where id = ${data.id}`;
    const dispute = rows[0];
    if (!dispute) {
      const err = new Error("النزاع غير موجود") as Error & { status: number };
      err.status = 404;
      throw err;
    }
    if (dispute.status !== "open") {
      const err = new Error("النزاع ده مقفول بالفعل") as Error & { status: number };
      err.status = 400;
      throw err;
    }
    await sql`
      update order_dispute
      set status = ${data.outcome}, resolution_note = ${data.resolutionNote},
          resolved_by = ${context.userId}, resolved_at = now()
      where id = ${data.id}
    `;
    await applyOrderStatus({
      orderId: dispute.order_id,
      from: "disputed",
      to: data.nextOrderStatus,
      actorUserId: context.userId,
      note: `قرار النزاع (${data.outcome === "resolved" ? "محلول" : "مرفوض"}): ${data.resolutionNote}`,
    });
    void logAudit({
      actorUserId: context.userId,
      action: "dispute.resolve",
      entityType: "order_dispute",
      entityId: data.id,
      detail: { outcome: data.outcome, nextOrderStatus: data.nextOrderStatus },
    });
    return { ok: true };
  });
