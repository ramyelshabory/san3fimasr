/**
 * Server-side data access for sections / factories / products / machines /
 * price tiers — the real-database replacement for the old client-only
 * `useFactories` Zustand store (which kept everything in `localStorage`, so
 * every browser saw its own copy and admin approvals never reached anyone
 * else). Schema: migrations/0003_app_data.sql.
 *
 * Reads are split public/admin: the public list only ever returns
 * `status = 'approved'` rows (what visitors are meant to see); the admin
 * list and every mutation require a verified session AND an `admin` role
 * row in `app_role` (see `requireAdmin`), checked on the SERVER — never
 * trust a client-sent role.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { logAudit, requireAdmin, requirePermission } from "@/lib/rbac";

export type FactoryStatus = "pending" | "approved" | "rejected" | "suspended";
export type FactoryPlan = "free" | "subscribed";

export type Machine = { id: string; type: string; count: number };
export type PriceTier = { id: string; min: number; max: number | null; price: number };
export type Product = {
  id: string;
  name: string;
  category: string;
  fabric: string;
  image: string;
  tiers: PriceTier[];
};
export type Factory = {
  id: string;
  name: string;
  sectionId: string;
  ownerUserId: string;
  area: string;
  address: string;
  phone: string;
  qualityCode: string;
  status: FactoryStatus;
  plan: FactoryPlan;
  dailyCapacity: number;
  rating: number;
  cover: string;
  specialties: string[];
  machines: Machine[];
  products: Product[];
  notes: string;
};
export type Section = { id: string; name: string; blurb: string };

function nid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

type FactoryRow = {
  id: string;
  name: string;
  section_id: string;
  owner_user_id: string | null;
  area: string;
  address: string;
  phone: string;
  quality_code: string;
  status: FactoryStatus;
  plan: FactoryPlan;
  daily_capacity: number;
  rating: string;
  cover: string;
  specialties: string[];
  notes: string;
};
type MachineRow = { id: string; factory_id: string; type: string; count: number };
type ProductRow = { id: string; factory_id: string; name: string; category: string; fabric: string; image: string };
type TierRow = { id: string; product_id: string; min_qty: number; max_qty: number | null; price: string };

/** Assemble flat rows (one query per table, not N+1 per factory) into the nested shape the UI expects. */
function assemble(factoryRows: FactoryRow[], machineRows: MachineRow[], productRows: ProductRow[], tierRows: TierRow[]): Factory[] {
  const tiersByProduct = new Map<string, PriceTier[]>();
  for (const t of tierRows) {
    const list = tiersByProduct.get(t.product_id) ?? [];
    list.push({ id: t.id, min: t.min_qty, max: t.max_qty, price: Number(t.price) });
    tiersByProduct.set(t.product_id, list);
  }
  const productsByFactory = new Map<string, Product[]>();
  for (const p of productRows) {
    const list = productsByFactory.get(p.factory_id) ?? [];
    list.push({
      id: p.id,
      name: p.name,
      category: p.category,
      fabric: p.fabric,
      image: p.image,
      tiers: tiersByProduct.get(p.id) ?? [],
    });
    productsByFactory.set(p.factory_id, list);
  }
  const machinesByFactory = new Map<string, Machine[]>();
  for (const m of machineRows) {
    const list = machinesByFactory.get(m.factory_id) ?? [];
    list.push({ id: m.id, type: m.type, count: m.count });
    machinesByFactory.set(m.factory_id, list);
  }
  return factoryRows.map((f) => ({
    id: f.id,
    name: f.name,
    sectionId: f.section_id,
    ownerUserId: f.owner_user_id ?? "",
    area: f.area,
    address: f.address,
    phone: f.phone,
    qualityCode: f.quality_code,
    status: f.status,
    plan: f.plan,
    dailyCapacity: f.daily_capacity,
    rating: Number(f.rating),
    cover: f.cover,
    specialties: Array.isArray(f.specialties) ? f.specialties : [],
    notes: f.notes,
    machines: machinesByFactory.get(f.id) ?? [],
    products: productsByFactory.get(f.id) ?? [],
  }));
}

async function loadAll(
  where: string,
  params: unknown[] = [],
): Promise<{ sections: Section[]; factories: Factory[] }> {
  const sql = await getSql();
  const sections = await sql<Section & { id: string }>`select id, name, blurb from section order by sort_order`;
  const factoryRows = await sql.query<FactoryRow>(
    `select * from factory ${where} order by created_at desc`,
    params,
  );
  const ids = factoryRows.map((f) => f.id);
  if (ids.length === 0) return { sections, factories: [] };
  const machineRows = await sql<MachineRow>`select * from machine where factory_id = any(${ids}) order by sort_order`;
  const productRows = await sql<ProductRow>`select * from product where factory_id = any(${ids}) order by sort_order`;
  const productIds = productRows.map((p) => p.id);
  const tierRows = productIds.length
    ? await sql<TierRow>`select * from price_tier where product_id = any(${productIds}) order by sort_order`
    : [];
  return { sections, factories: assemble(factoryRows, machineRows, productRows, tierRows) };
}

/** Public: approved factories only — what visitors browsing the directory see. */
export const listFactoriesPublic = createServerFn({ method: "GET" }).handler(async () => {
  return loadAll("where status = 'approved'");
});

export type FactoryMeta = { name: string; area: string; qualityCode: string; cover: string } | null;

/**
 * Minimal public lookup for ONE factory — just the handful of fields a
 * page's <head> needs (title/description/og:image), not the full nested
 * products/machines/tiers shape `listFactoriesPublic` assembles. Used by
 * `/directory/$factoryId`'s route `loader` so the page's meta tags describe
 * the actual factory (name, area, cover photo) instead of the generic
 * site-wide default — this is what a WhatsApp/Facebook link preview and a
 * search-engine snippet actually read, and neither executes the
 * client-side `useFactoriesData()` query the page itself renders from.
 * Deliberately returns `null` (never throws) for a missing/non-approved
 * id, so a bad link just falls back to the page's own "not available"
 * message and the site-wide default meta, rather than a 500.
 */
export const getFactoryMeta = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ id: z.string() }).parse(input))
  .handler(async ({ data }): Promise<FactoryMeta> => {
    const sql = await getSql();
    const rows = await sql<{ name: string; area: string; quality_code: string; cover: string }>`
      select name, area, quality_code, cover from factory where id = ${data.id} and status = 'approved'
    `;
    const row = rows[0];
    return row ? { name: row.name, area: row.area, qualityCode: row.quality_code, cover: row.cover } : null;
  });

/** Admin: every factory regardless of status. Requires the `admin` role. */
export const listFactoriesAdmin = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    await requirePermission(context.userId, "quality", "view");
    return loadAll("");
  });

/**
 * A signed-in factory owner's own factories, regardless of status — so a
 * still-`pending` or `rejected` factory stays visible/editable to its
 * owner on their profile page even though the public list hides it.
 * No admin role required: scoped to `owner_user_id = context.userId` only.
 */
export const listFactoriesMine = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    return loadAll("where owner_user_id = $1", [context.userId]);
  });

const sectionInput = z.object({ name: z.string().min(1) });
export const addSection = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => sectionInput.parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    const sql = await getSql();
    const id = nid("sec");
    await sql`insert into section (id, name, blurb, sort_order)
      values (${id}, ${data.name.trim()}, 'قسم أضافه الأدمن', (select coalesce(max(sort_order), 0) + 1 from section))`;
    return { id };
  });

const factoryDraft = z.object({
  name: z.string().optional(),
  sectionId: z.string().optional(),
  ownerUserId: z.string().optional(),
  area: z.string().optional(),
  address: z.string().optional(),
  phone: z.string().optional(),
  dailyCapacity: z.number().optional(),
  specialties: z.array(z.string()).optional(),
  machines: z.array(z.object({ type: z.string(), count: z.number() })).optional(),
  notes: z.string().optional(),
});

/**
 * Create a factory. Two legitimate callers: an admin adding one from the
 * dashboard, or a newly-registered factory owner creating their own
 * listing at sign-up — so this only requires a session, not the admin
 * role, but always force-sets `ownerUserId` to the caller (never trust a
 * client-supplied owner id) and always starts `pending` (never
 * self-approved).
 */
export const createFactory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => factoryDraft.parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const sql = await getSql();
    const id = nid("f");
    const sections = await sql<{ id: string }>`select id from section order by sort_order limit 1`;
    await sql`
      insert into factory (id, section_id, owner_user_id, name, area, address, phone, status, daily_capacity, cover, specialties, notes)
      values (
        ${id}, ${data.sectionId || sections[0]?.id || "clothes"}, ${context.userId},
        ${data.name?.trim() || "مصنع جديد"}, ${data.area || "شبرا الخيمة"}, ${data.address || ""},
        ${data.phone || ""}, 'pending', ${data.dailyCapacity || 500}, '/media/workshop-1.jpg',
        ${JSON.stringify(data.specialties?.length ? data.specialties : [])}, ${data.notes || ""}
      )`;
    const machines = data.machines?.length ? data.machines : [{ type: "أوفر", count: 10 }];
    for (const [i, m] of machines.entries()) {
      await sql`insert into machine (id, factory_id, type, count, sort_order) values (${nid("m")}, ${id}, ${m.type}, ${m.count}, ${i})`;
    }
    return { id };
  });

const statusInput = z.object({ id: z.string(), status: z.enum(["pending", "approved", "rejected", "suspended"]) });
export const setFactoryStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => statusInput.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "quality", "approve");
    const sql = await getSql();
    const rows = await sql<{ quality_code: string }>`select quality_code from factory where id = ${data.id}`;
    if (!rows.length) throw new Error("not found");
    let qualityCode = rows[0].quality_code;
    if (data.status === "approved" && !qualityCode) {
      const countRows = await sql<{ count: string }>`select count(*)::text as count from factory`;
      qualityCode = `SM-2026-${String(Number(countRows[0]?.count ?? 0) + 10).padStart(3, "0")}`;
    }
    await sql`update factory set status = ${data.status}, quality_code = ${qualityCode}, updated_at = now() where id = ${data.id}`;
    void logAudit({
      actorUserId: context.userId,
      action: "factory.set_status",
      entityType: "factory",
      entityId: data.id,
      detail: { status: data.status, qualityCode },
    });
    return { ok: true };
  });

const planInput = z.object({ id: z.string(), plan: z.enum(["free", "subscribed"]) });
/**
 * The subscription plan ("free" during year 1, "subscribed" after) — the
 * real-database replacement for the old `usePlatform.plans` Zustand slice,
 * which only ever lived in one browser's localStorage.
 */
export const setFactoryPlan = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => planInput.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "accounts", "edit");
    const sql = await getSql();
    await sql`update factory set plan = ${data.plan}, updated_at = now() where id = ${data.id}`;
    void logAudit({ actorUserId: context.userId, action: "factory.set_plan", entityType: "factory", entityId: data.id, detail: { plan: data.plan } });
    return { ok: true };
  });

const factoryPatch = z.object({
  id: z.string(),
  patch: z.object({
    name: z.string().optional(),
    sectionId: z.string().optional(),
    area: z.string().optional(),
    address: z.string().optional(),
    phone: z.string().optional(),
    dailyCapacity: z.number().optional(),
    notes: z.string().optional(),
    qualityCode: z.string().optional(),
    specialties: z.array(z.string()).optional(),
  }),
});
export const updateFactory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => factoryPatch.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "quality", "edit");
    const sql = await getSql();
    const p = data.patch;
    await sql`
      update factory set
        name = coalesce(${p.name ?? null}, name),
        section_id = coalesce(${p.sectionId ?? null}, section_id),
        area = coalesce(${p.area ?? null}, area),
        address = coalesce(${p.address ?? null}, address),
        phone = coalesce(${p.phone ?? null}, phone),
        daily_capacity = coalesce(${p.dailyCapacity ?? null}, daily_capacity),
        notes = coalesce(${p.notes ?? null}, notes),
        quality_code = coalesce(${p.qualityCode ?? null}, quality_code),
        specialties = coalesce(${p.specialties ? JSON.stringify(p.specialties) : null}::jsonb, specialties),
        updated_at = now()
      where id = ${data.id}`;
    return { ok: true };
  });

const machineAdd = z.object({ factoryId: z.string() });
export const addMachine = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => machineAdd.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "quality", "add");
    const sql = await getSql();
    const id = nid("m");
    await sql`insert into machine (id, factory_id, type, count, sort_order)
      values (${id}, ${data.factoryId}, 'أوفر', 1, (select coalesce(max(sort_order), 0) + 1 from machine where factory_id = ${data.factoryId}))`;
    return { id };
  });

const machinePatch = z.object({ id: z.string(), patch: z.object({ type: z.string().optional(), count: z.number().optional() }) });
export const updateMachine = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => machinePatch.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "quality", "edit");
    const sql = await getSql();
    await sql`update machine set type = coalesce(${data.patch.type ?? null}, type), count = coalesce(${data.patch.count ?? null}, count) where id = ${data.id}`;
    return { ok: true };
  });

export const removeMachine = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => z.object({ id: z.string() }).parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "quality", "delete");
    const sql = await getSql();
    await sql`delete from machine where id = ${data.id}`;
    return { ok: true };
  });

export const addProduct = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => z.object({ factoryId: z.string() }).parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "quality", "add");
    const sql = await getSql();
    const id = nid("p");
    await sql`insert into product (id, factory_id, name, category, fabric, image, sort_order)
      values (${id}, ${data.factoryId}, 'منتج جديد', 'تيشيرت', 'قطن', '/media/tee.jpg',
        (select coalesce(max(sort_order), 0) + 1 from product where factory_id = ${data.factoryId}))`;
    await sql`insert into price_tier (id, product_id, min_qty, max_qty, price, sort_order) values (${nid("t")}, ${id}, 50, null, 100, 0)`;
    return { id };
  });

const productPatch = z.object({
  id: z.string(),
  patch: z.object({
    name: z.string().optional(),
    category: z.string().optional(),
    fabric: z.string().optional(),
    image: z.string().optional(),
  }),
});
export const updateProduct = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => productPatch.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "quality", "edit");
    const sql = await getSql();
    const p = data.patch;
    await sql`update product set
      name = coalesce(${p.name ?? null}, name),
      category = coalesce(${p.category ?? null}, category),
      fabric = coalesce(${p.fabric ?? null}, fabric),
      image = coalesce(${p.image ?? null}, image)
      where id = ${data.id}`;
    return { ok: true };
  });

export const removeProduct = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => z.object({ id: z.string() }).parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "quality", "delete");
    const sql = await getSql();
    await sql`delete from product where id = ${data.id}`;
    return { ok: true };
  });

export const addTier = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => z.object({ productId: z.string() }).parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "quality", "add");
    const sql = await getSql();
    const id = nid("t");
    await sql`insert into price_tier (id, product_id, min_qty, max_qty, price, sort_order)
      values (${id}, ${data.productId}, 100, null, 90,
        (select coalesce(max(sort_order), 0) + 1 from price_tier where product_id = ${data.productId}))`;
    return { id };
  });

const tierPatch = z.object({
  id: z.string(),
  patch: z.object({ min: z.number().optional(), max: z.number().nullable().optional(), price: z.number().optional() }),
});
export const updateTier = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => tierPatch.parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "quality", "edit");
    const sql = await getSql();
    const current = await sql<{ min_qty: number; max_qty: number | null; price: string }>`select min_qty, max_qty, price from price_tier where id = ${data.id}`;
    if (!current.length) throw new Error("not found");
    const p = data.patch;
    const minQty = p.min ?? current[0].min_qty;
    const maxQty = p.max !== undefined ? p.max : current[0].max_qty;
    const price = p.price ?? Number(current[0].price);
    await sql`update price_tier set min_qty = ${minQty}, max_qty = ${maxQty}, price = ${price} where id = ${data.id}`;
    if (p.price !== undefined && p.price !== Number(current[0].price)) {
      void logAudit({
        actorUserId: context.userId,
        action: "price_tier.update_price",
        entityType: "price_tier",
        entityId: data.id,
        detail: { from: Number(current[0].price), to: p.price },
      });
    }
    return { ok: true };
  });

export const removeTier = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => z.object({ id: z.string() }).parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(context.userId, "quality", "delete");
    const sql = await getSql();
    await sql`delete from price_tier where id = ${data.id}`;
    return { ok: true };
  });
