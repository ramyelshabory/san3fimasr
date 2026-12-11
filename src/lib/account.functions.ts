import { createHash, randomBytes } from "node:crypto";
import { createServerFn } from "@tanstack/react-start";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { isPhoneEmail } from "@/lib/account-id";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { emailConfigured, sendEmail } from "@/lib/email.server";

const kindSchema = z.object({
  kind: z.enum(["auto", "factory", "buyer"]).optional(),
});

function codeHash(code: string) {
  return createHash("sha256").update(code).digest("hex");
}

export const claimAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .inputValidator((input: unknown) => kindSchema.parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const sql = await getSql();
    const users = await sql<{ email: string }>`select email from "user" where id = ${context.userId}`;
    const email = users[0]?.email ?? "";
    const isEmail = Boolean(email) && !isPhoneEmail(email);
    const kind = data.kind === "factory" ? "factory" : "buyer";
    const emailKind = isEmail ? "email" : "phone";
    const rows = await sql<{ role: string }>`
      insert into app_role (user_id, role)
      select ${context.userId},
        case
          when ${emailKind} = 'email' and not exists (select 1 from app_role where role = 'admin') then 'admin'
          when ${kind} = 'factory' then 'factory'
          else 'buyer'
        end
      where not exists (select 1 from app_role where user_id = ${context.userId})
      returning role
    `;
    // Link this login to a team-member profile an admin already added by
    // email (migrations/0009_roles_and_employee_accounts.sql) — the first
    // time that email signs in, it starts getting the module permissions
    // its assigned role grants, with no further action from the admin.
    // Never overwrites an existing link (first sign-in wins) and never
    // matches a blank email (every employee row defaults to '').
    if (isEmail && email) {
      await sql`
        update employee set account_user_id = ${context.userId}
        where account_user_id is null and email != '' and lower(email) = lower(${email})
      `;
    }
    if (rows[0]) return { role: rows[0].role };
    const existing = await sql<{ role: string }>`select role from app_role where user_id = ${context.userId}`;
    return { role: existing[0]?.role ?? "buyer" };
  });

export const getMyRole = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const rows = await sql<{ role: string }>`select role from app_role where user_id = ${context.userId}`;
    return { role: rows[0]?.role ?? null };
  });

export type MyAccess =
  | { kind: "admin" }
  | { kind: "employee"; employeeName: string; roleName: string; permissions: Record<string, string[]> }
  | { kind: "none" };

/**
 * What this signed-in account may do in the admin dashboard: the real
 * platform owner (`app_role = 'admin'`), an active team member linked to a
 * role (migrations/0009), or neither. Used by the `/admin` route guard and
 * `useAdminAccess`/`Gate` so a team member with a scoped role can reach the
 * dashboard (and only the sections their role grants) without needing the
 * `admin` app_role at all — see `requirePermission` in rbac.ts for the
 * matching server-side enforcement every mutation already goes through.
 */
export const getMyAccess = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<MyAccess> => {
    const sql = await getSql();
    const roleRows = await sql<{ role: string }>`select role from app_role where user_id = ${context.userId}`;
    if (roleRows[0]?.role === "admin") return { kind: "admin" };
    const rows = await sql<{ name: string; role_name: string; permissions: unknown }>`
      select e.name, r.name as role_name, r.permissions
      from employee e
      join role r on r.id = e.role_id
      where e.account_user_id = ${context.userId} and e.active = true
    `;
    const row = rows[0];
    if (!row) return { kind: "none" };
    return {
      kind: "employee",
      employeeName: row.name,
      roleName: row.role_name,
      permissions: (row.permissions as Record<string, string[]>) ?? {},
    };
  });

const resetRequest = z.object({ email: z.string().min(3) });

export const requestPasswordReset = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => resetRequest.parse(input))
  .handler(async ({ data }) => {
    const sql = await getSql();
    const email = data.email.trim().toLowerCase();
    const users = await sql<{ id: string }>`select id from "user" where lower(email) = ${email}`;
    if (!users.length) return { found: false as const };
    const code = String(100000 + (randomBytes(3).readUIntBE(0, 3) % 900000));
    const id = randomBytes(12).toString("hex");
    const expires = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    await sql`
      insert into password_reset (id, email, code_hash, expires_at)
      values (${id}, ${email}, ${codeHash(code)}, ${expires})
    `;
    // Security: once a real email provider is configured, the code must never
    // be returned to the client — it goes to the account's inbox only.
    // Without one configured (local/dev/preview with no RESEND_API_KEY), fall
    // back to the old behavior of returning it so the on-screen dev flow
    // keeps working.
    if (isPhoneEmail(email)) {
      // Phone-based accounts have no real inbox to email; keep the on-screen
      // fallback for these regardless of email configuration.
      return { found: true as const, code };
    }
    if (!emailConfigured()) {
      return { found: true as const, code };
    }
    const sent = await sendEmail({
      to: email,
      subject: "كود استعادة كلمة السر — صنع في مصر",
      html: `
        <div dir="rtl" style="font-family:sans-serif;font-size:16px;line-height:1.6">
          <p>طلبت استعادة كلمة السر لحسابك في <b>صنع في مصر</b>.</p>
          <p>كود الاستعادة:</p>
          <p style="font-size:28px;font-weight:bold;letter-spacing:4px">${code}</p>
          <p>الكود صالح لمدة 15 دقيقة. لو ما طلبتش الاستعادة دي، تجاهل الرسالة دي.</p>
        </div>
      `,
    });
    // If the send genuinely failed (provider down, bad key), do NOT fall back
    // to revealing the code — that would reopen the exact leak this is
    // fixing. Tell the client delivery failed instead; the user can retry.
    if (!sent) return { found: true as const, code: undefined, deliveryFailed: true as const };
    return { found: true as const, code: undefined };
  });

const resetConfirm = z.object({
  email: z.string().min(3),
  code: z.string().min(4),
  password: z.string().min(8),
});

export const confirmPasswordReset = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => resetConfirm.parse(input))
  .handler(async ({ data }) => {
    const sql = await getSql();
    const email = data.email.trim().toLowerCase();
    const rows = await sql<{ id: string }>`
      select id from password_reset
      where email = ${email}
        and code_hash = ${codeHash(data.code.trim())}
        and used = false
        and expires_at > now()
      limit 1
    `;
    if (!rows[0]) return { ok: false as const, reason: "الكود غير صحيح أو انتهت صلاحيته." };
    const users = await sql<{ id: string }>`select id from "user" where lower(email) = ${email}`;
    const userId = users[0]?.id;
    if (!userId) return { ok: false as const, reason: "مفيش حساب بالإيميل ده." };
    const password = await hashPassword(data.password);
    const updated = await sql<{ id: string }>`
      update "account"
      set password = ${password}, "updatedAt" = now()
      where "userId" = ${userId} and "providerId" = 'credential'
      returning id
    `;
    if (!updated.length) {
      // No credential account yet — this user only ever signed in via Google
      // (or another federated provider), so there's nothing to UPDATE. Add
      // one, the same way Better Auth's own email/password sign-up does
      // (`accountId = user.id`, `providerId = 'credential'`), so a Google-only
      // account can now ALSO sign in with an email/mobile + password it sets
      // here — it's additive, the Google sign-in keeps working exactly as
      // before.
      await sql`
        insert into "account" (id, "accountId", "providerId", "userId", password, "updatedAt")
        values (${randomBytes(12).toString("hex")}, ${userId}, 'credential', ${userId}, ${password}, now())
      `;
    }
    await sql`update password_reset set used = true where id = ${rows[0].id}`;
    return { ok: true as const };
  });
