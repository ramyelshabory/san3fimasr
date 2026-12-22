/**
 * Deletes an account and the personal data attached to it. No framework
 * imports, so it can be tested against a real (PGLite) database.
 *
 * A factory that already has orders or invoices cannot be dropped: the rows
 * cascade, and they are the buyer's record too. It is stripped of everything
 * identifying and taken offline instead. /delete-account says so publicly.
 */
type Sql = <T>(strings: TemplateStringsArray, ...values: unknown[]) => Promise<T[]>;

export const DELETED_FACTORY_NAME = "مصنع محذوف";

export async function deleteAccountData(
  sql: Sql,
  userId: string,
): Promise<"deleted" | "admin_blocked" | "not_found"> {
  const users = await sql<{ email: string }>`select email from "user" where id = ${userId}`;
  if (!users[0]) return "not_found";
  // Removing the platform owner would leave the dashboard with nobody in charge.
  const role = await sql<{ role: string }>`select role from app_role where user_id = ${userId}`;
  if (role[0]?.role === "admin") return "admin_blocked";

  // One statement per step, each safe to repeat, with the account itself last:
  // if a step fails the person can simply try again.
  await sql`
    delete from factory f where f.owner_user_id = ${userId}
      and not exists (select 1 from "order" o where o.factory_id = f.id)
      and not exists (select 1 from factory_subscription_invoice i where i.factory_id = f.id)
  `;
  await sql`
    delete from product where factory_id in (select id from factory where owner_user_id = ${userId})
  `;
  await sql`
    update "order" set factory_name = ${DELETED_FACTORY_NAME}
    where factory_id in (select id from factory where owner_user_id = ${userId})
  `;
  await sql`
    update factory set name = ${DELETED_FACTORY_NAME}, area = '', address = '', phone = '',
      notes = '', specialties = '[]'::jsonb, status = 'suspended', updated_at = now(),
      owner_user_id = null
    where owner_user_id = ${userId}
  `;
  await sql`delete from password_reset where lower(email) = lower(${users[0].email})`;
  await sql`delete from app_role where user_id = ${userId}`;
  await sql`delete from "user" where id = ${userId}`;
  return "deleted";
}
