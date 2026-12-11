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

export type OrderStatus = "new" | "reviewing" | "accepted" | "declined";
export type OrderMode = "listed" | "offer";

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
  status: z.enum(["new", "reviewing", "accepted", "declined"]),
});
export const setOrderStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => statusInput.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "orders", "approve");
    const sql = await getSql();
    await sql`update "order" set status = ${data.status}, updated_at = now() where id = ${data.id}`;
    void logAudit({
      actorUserId: context.userId,
      action: "order.set_status",
      entityType: "order",
      entityId: data.id,
      detail: { status: data.status },
    });
    return { ok: true };
  });
