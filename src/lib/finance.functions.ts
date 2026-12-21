/**
 * Server-side data access for the accounts/finance module (Phase 12).
 * Schema: migrations/0011_finance.sql. RBAC module: "accounts" — the same
 * one `/admin/accounts` already gates (migration 0009 seeds it for
 * role-owner, role-accountant and role-viewer; no new role/permission rows
 * were needed for this phase).
 *
 * Permission levels here deliberately match what's already seeded for
 * role-accountant (view + edit only, no add/delete/approve): every
 * day-to-day accountant action below (recording an expense, generating or
 * paying an invoice) only requires "edit". Deleting an expense record or
 * waiving a debt is treated as an owner-level decision ("delete"/
 * "approve" — role-accountant has neither), same as changing the
 * platform's own commission rate.
 *
 * Three money streams tracked here:
 *  - order commission revenue (captured once, at the moment an order is
 *    marked `completed` — see `recordOrderCompletionCommission`, called
 *    from orders.functions.ts's `applyOrderStatus`)
 *  - factory subscription invoices — reusing the existing `factory.plan`
 *    ('free' | 'subscribed') toggle on `/admin/accounts` as the billing
 *    signal, rather than inventing a second "is this factory billable"
 *    rule: once an admin flips a factory to 'subscribed', it becomes
 *    eligible for a recurring invoice the admin team generates and tracks
 *    to paid/waived
 *  - general operating expenses, optionally tagged to a department
 *
 * `getFinanceSettingsRaw` / `recordOrderCompletionCommission` are plain
 * helpers, not server fns — they're called directly, server-side, from
 * orders.functions.ts.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { logAudit, requirePermission } from "@/lib/rbac";

function nid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export type FinanceSettings = {
  commissionRate: number;
  subscriptionPrice: number;
};

type FinanceSettingRow = {
  commission_rate: string;
  subscription_price: string;
};

function toFinanceSettings(row: FinanceSettingRow): FinanceSettings {
  return {
    commissionRate: Number(row.commission_rate),
    subscriptionPrice: Number(row.subscription_price),
  };
}

/** Not a server fn — used both by this module's own server fns and by
 * orders.functions.ts to read the current commission rate. */
export async function getFinanceSettingsRaw(): Promise<FinanceSettings> {
  const sql = await getSql();
  const rows = await sql<FinanceSettingRow>`select * from finance_setting where id = 'default'`;
  const row = rows[0];
  if (!row) {
    return { commissionRate: 0.08, subscriptionPrice: 500 };
  }
  return toFinanceSettings(row);
}

export const getFinanceSettings = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requirePermission(context.userId, "accounts", "view");
    return getFinanceSettingsRaw();
  });

const settingsDraft = z.object({
  commissionRate: z.number().min(0).max(1),
  subscriptionPrice: z.number().min(0),
});

/** Changing the platform's own commission rate / subscription price is an
 * owner-level policy decision, not routine bookkeeping — requires
 * "approve" (role-accountant doesn't have it, role-owner does). */
export const updateFinanceSettings = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => settingsDraft.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "accounts", "approve");
    const sql = await getSql();
    await sql`
      update finance_setting set
        commission_rate = ${data.commissionRate},
        subscription_price = ${data.subscriptionPrice},
        updated_at = now()
      where id = 'default'
    `;
    void logAudit({
      actorUserId: context.userId,
      action: "finance.update_settings",
      entityType: "finance_setting",
      entityId: "default",
      detail: data,
    });
    return { ok: true };
  });

// ---------------------------------------------------------------------------
// Order commission (called from orders.functions.ts, not exposed as a fn)
// ---------------------------------------------------------------------------

/**
 * Freezes the commission owed on one order at today's rate. Called once,
 * right after an order's status is set to `completed` (whichever path got
 * it there — the normal admin flow or a resolved dispute). Safe to call
 * more than once for the same order (e.g. completed -> disputed ->
 * completed again): it simply re-prices at the then-current rate.
 */
export async function recordOrderCompletionCommission(orderId: string): Promise<void> {
  const sql = await getSql();
  const settings = await getFinanceSettingsRaw();
  const rows = await sql<{ quantity: number; unit_price: string }>`
    select quantity, unit_price from "order" where id = ${orderId}
  `;
  const order = rows[0];
  if (!order) return;
  const amount = Number(order.quantity) * Number(order.unit_price) * settings.commissionRate;
  await sql`
    update "order" set commission_rate = ${settings.commissionRate}, commission_amount = ${amount}
    where id = ${orderId}
  `;
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------

export type Expense = {
  id: string;
  category: string;
  departmentId: string | null;
  amount: number;
  note: string;
  spentAt: string;
  createdAt: string;
};

type ExpenseRow = {
  id: string;
  category: string;
  department_id: string | null;
  amount: string;
  note: string;
  spent_at: string;
  created_at: string;
};

function toExpense(row: ExpenseRow): Expense {
  return {
    id: row.id,
    category: row.category,
    departmentId: row.department_id,
    amount: Number(row.amount),
    note: row.note,
    spentAt: row.spent_at,
    createdAt: row.created_at,
  };
}

export const listExpenses = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requirePermission(context.userId, "accounts", "view");
    const sql = await getSql();
    const rows = await sql<ExpenseRow>`
      select * from expense order by spent_at desc, created_at desc
    `;
    return { expenses: rows.map(toExpense) };
  });

const expenseDraft = z.object({
  category: z.string().min(1),
  departmentId: z.string().optional(),
  amount: z.number().positive(),
  note: z.string().optional(),
  spentAt: z.string().optional(),
});

/** Recording an expense is the accountant's routine, day-to-day job — only
 * requires "edit" (role-accountant has it). */
export const addExpense = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => expenseDraft.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "accounts", "edit");
    const sql = await getSql();
    const id = nid("exp");
    await sql`
      insert into expense (id, category, department_id, amount, note, spent_at, created_by)
      values (
        ${id}, ${data.category.trim()}, ${data.departmentId ?? null}, ${data.amount},
        ${data.note ?? ""}, ${data.spentAt ?? new Date().toISOString().slice(0, 10)}, ${context.userId}
      )
    `;
    void logAudit({
      actorUserId: context.userId,
      action: "finance.add_expense",
      entityType: "expense",
      entityId: id,
      detail: { category: data.category, amount: data.amount },
    });
    return { id };
  });

/** Deleting a recorded expense is owner-level ("delete" — role-accountant
 * doesn't have it): bookkeeping corrections go through an owner. */
export const deleteExpense = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => z.object({ id: z.string() }).parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "accounts", "delete");
    const sql = await getSql();
    await sql`delete from expense where id = ${data.id}`;
    void logAudit({
      actorUserId: context.userId,
      action: "finance.delete_expense",
      entityType: "expense",
      entityId: data.id,
    });
    return { ok: true };
  });

// ---------------------------------------------------------------------------
// Factory subscription invoices
// ---------------------------------------------------------------------------

export type SubscriptionInvoiceStatus = "pending" | "paid" | "waived" | "overdue";

export type SubscriptionInvoice = {
  id: string;
  factoryId: string;
  factoryName: string;
  periodStart: string;
  periodEnd: string;
  amount: number;
  status: SubscriptionInvoiceStatus;
  dueDate: string;
  paidAt: string | null;
  note: string;
  createdAt: string;
};

type SubscriptionInvoiceRow = {
  id: string;
  factory_id: string;
  factory_name: string;
  period_start: string;
  period_end: string;
  amount: string;
  status: SubscriptionInvoiceStatus;
  due_date: string;
  paid_at: string | null;
  note: string;
  created_at: string;
};

function toSubscriptionInvoice(row: SubscriptionInvoiceRow): SubscriptionInvoice {
  return {
    id: row.id,
    factoryId: row.factory_id,
    factoryName: row.factory_name,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    amount: Number(row.amount),
    status: row.status,
    dueDate: row.due_date,
    paidAt: row.paid_at,
    note: row.note,
    createdAt: row.created_at,
  };
}

/** Admin: every invoice, open ones (pending/overdue) first, then soonest due. */
export const listSubscriptionInvoices = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requirePermission(context.userId, "accounts", "view");
    const sql = await getSql();
    const rows = await sql<SubscriptionInvoiceRow>`
      select i.*, f.name as factory_name
      from factory_subscription_invoice i
      join factory f on f.id = i.factory_id
      order by (i.status in ('pending', 'overdue')) desc, i.due_date asc
    `;
    return { invoices: rows.map(toSubscriptionInvoice) };
  });

/**
 * Admin: generate this month's subscription invoice for every factory
 * already flipped to `plan = 'subscribed'` on `/admin/accounts` (the
 * existing free/subscribed toggle — see migration 0011's header note) that
 * doesn't already have one for the current month. Safe to run repeatedly
 * (a unique index on (factory_id, period_start) plus an explicit existence
 * check make it a no-op for factories already billed this period).
 */
export const generateSubscriptionInvoices = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requirePermission(context.userId, "accounts", "edit");
    const sql = await getSql();
    const settings = await getFinanceSettingsRaw();
    const due = await sql<{ id: string }>`
      select id from factory where plan = 'subscribed' and status = 'approved'
    `;
    let created = 0;
    for (const factory of due) {
      const existing = await sql<{ id: string }>`
        select id from factory_subscription_invoice
        where factory_id = ${factory.id}
          and period_start = date_trunc('month', current_date)::date
      `;
      if (existing.length > 0) continue;
      await sql`
        insert into factory_subscription_invoice
          (id, factory_id, period_start, period_end, amount, due_date)
        values (
          ${nid("inv")}, ${factory.id},
          date_trunc('month', current_date)::date,
          (date_trunc('month', current_date) + interval '1 month - 1 day')::date,
          ${settings.subscriptionPrice},
          (date_trunc('month', current_date) + interval '1 month - 1 day')::date
        )
      `;
      created += 1;
    }
    if (created > 0) {
      void logAudit({
        actorUserId: context.userId,
        action: "finance.generate_invoices",
        entityType: "factory_subscription_invoice",
        entityId: "batch",
        detail: { created },
      });
    }
    return { created };
  });

export const markInvoicePaid = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => z.object({ id: z.string() }).parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "accounts", "edit");
    const sql = await getSql();
    const rows = await sql<{ status: SubscriptionInvoiceStatus }>`
      select status from factory_subscription_invoice where id = ${data.id}
    `;
    const current = rows[0]?.status;
    if (!current) {
      const err = new Error("الفاتورة غير موجودة") as Error & { status: number };
      err.status = 404;
      throw err;
    }
    if (current === "paid" || current === "waived") {
      const err = new Error("الفاتورة دي مقفولة بالفعل") as Error & { status: number };
      err.status = 400;
      throw err;
    }
    await sql`
      update factory_subscription_invoice
      set status = 'paid', paid_at = now(), updated_at = now()
      where id = ${data.id}
    `;
    void logAudit({
      actorUserId: context.userId,
      action: "finance.mark_invoice_paid",
      entityType: "factory_subscription_invoice",
      entityId: data.id,
    });
    return { ok: true };
  });

/** Waiving a factory's debt is owner-level ("approve" — role-accountant
 * doesn't have it). */
export const waiveInvoice = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => z.object({ id: z.string(), note: z.string().optional() }).parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "accounts", "approve");
    const sql = await getSql();
    const rows = await sql<{ status: SubscriptionInvoiceStatus }>`
      select status from factory_subscription_invoice where id = ${data.id}
    `;
    const current = rows[0]?.status;
    if (!current) {
      const err = new Error("الفاتورة غير موجودة") as Error & { status: number };
      err.status = 404;
      throw err;
    }
    if (current === "paid" || current === "waived") {
      const err = new Error("الفاتورة دي مقفولة بالفعل") as Error & { status: number };
      err.status = 400;
      throw err;
    }
    await sql`
      update factory_subscription_invoice
      set status = 'waived', note = ${data.note ?? ""}, updated_at = now()
      where id = ${data.id}
    `;
    void logAudit({
      actorUserId: context.userId,
      action: "finance.waive_invoice",
      entityType: "factory_subscription_invoice",
      entityId: data.id,
    });
    return { ok: true };
  });

// ---------------------------------------------------------------------------
// Summary report
// ---------------------------------------------------------------------------

export type FinanceSummary = {
  orderRevenue: number;
  subscriptionRevenue: number;
  pendingSubscriptionRevenue: number;
  totalExpenses: number;
  net: number;
};

export const getFinanceSummary = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requirePermission(context.userId, "accounts", "view");
    const sql = await getSql();
    const [orderRevenueRow] = await sql<{ total: string }>`
      select coalesce(sum(commission_amount), 0) as total from "order" where status = 'completed'
    `;
    const [subscriptionRevenueRow] = await sql<{ total: string }>`
      select coalesce(sum(amount), 0) as total from factory_subscription_invoice where status = 'paid'
    `;
    const [pendingSubscriptionRow] = await sql<{ total: string }>`
      select coalesce(sum(amount), 0) as total from factory_subscription_invoice where status in ('pending', 'overdue')
    `;
    const [expensesRow] = await sql<{ total: string }>`
      select coalesce(sum(amount), 0) as total from expense
    `;
    const orderRevenue = Number(orderRevenueRow?.total ?? 0);
    const subscriptionRevenue = Number(subscriptionRevenueRow?.total ?? 0);
    const pendingSubscriptionRevenue = Number(pendingSubscriptionRow?.total ?? 0);
    const totalExpenses = Number(expensesRow?.total ?? 0);
    const summary: FinanceSummary = {
      orderRevenue,
      subscriptionRevenue,
      pendingSubscriptionRevenue,
      totalExpenses,
      net: orderRevenue + subscriptionRevenue - totalExpenses,
    };
    return summary;
  });
