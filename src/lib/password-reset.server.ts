/**
 * Password-reset rules, kept free of framework imports so they can be tested
 * against a real (PGLite) database. The server functions in
 * account.functions.ts are thin wrappers around these.
 *
 * The one rule everything here serves: a reset code may only reach the person
 * who owns the account. It is never handed to the caller, because the caller
 * is anonymous and only has to know an email or a phone number.
 */
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

type Sql = <T>(strings: TemplateStringsArray, ...values: unknown[]) => Promise<T[]>;

export const MAX_ATTEMPTS = 5;
export const MAX_CODES_PER_WINDOW = 3;

export function codeHash(code: string) {
  return createHash("sha256").update(code).digest("hex");
}

export type IssueResult =
  | { status: "issued"; code: string }
  | { status: "no_account" }
  | { status: "too_many" };

/** Issues a code and retires any earlier one, so a single code is live per account. */
export async function issueResetCode(sql: Sql, email: string): Promise<IssueResult> {
  const users = await sql<{ id: string }>`select id from "user" where lower(email) = ${email}`;
  if (!users.length) return { status: "no_account" };
  const recent = await sql<{ n: number }>`
    select count(*)::int as n from password_reset
    where email = ${email} and created_at > now() - interval '15 minutes'
  `;
  if ((recent[0]?.n ?? 0) >= MAX_CODES_PER_WINDOW) return { status: "too_many" };
  await sql`update password_reset set used = true where email = ${email} and used = false`;
  const code = String(randomInt(100000, 1000000));
  await sql`
    insert into password_reset (id, email, code_hash, expires_at)
    values (${randomBytes(12).toString("hex")}, ${email}, ${codeHash(code)}, now() + interval '15 minutes')
  `;
  return { status: "issued", code };
}

/**
 * Spends one attempt on the live code and, if it matches, uses it up. The
 * attempt is counted in the same statement that reads the hash, so parallel
 * guesses cannot get past the limit.
 */
export async function redeemResetCode(sql: Sql, email: string, code: string): Promise<boolean> {
  const rows = await sql<{ id: string; code_hash: string }>`
    update password_reset set attempts = attempts + 1
    where email = ${email} and used = false and expires_at > now() and attempts < ${MAX_ATTEMPTS}
    returning id, code_hash
  `;
  const given = Buffer.from(codeHash(code.trim()), "hex");
  const match = rows.find((row) => timingSafeEqual(Buffer.from(row.code_hash, "hex"), given));
  if (!match) return false;
  const spent = await sql<{ id: string }>`
    update password_reset set used = true where id = ${match.id} and used = false returning id
  `;
  return spent.length > 0;
}

/**
 * Gives a signed-in account the team-member profile an admin created for its
 * email. Only a VERIFIED email counts: anyone can sign up with someone else's
 * address and a password, and this link carries dashboard permissions.
 */
export async function linkEmployeeByVerifiedEmail(sql: Sql, userId: string): Promise<void> {
  await sql`
    update employee e set account_user_id = u.id
    from "user" u
    where u.id = ${userId} and u."emailVerified" = true
      and e.account_user_id is null and e.email <> '' and lower(e.email) = lower(u.email)
  `;
}
