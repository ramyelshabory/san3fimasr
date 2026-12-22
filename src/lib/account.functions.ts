import { randomBytes } from "node:crypto";
import { createServerFn } from "@tanstack/react-start";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { isPhoneEmail } from "@/lib/account-id";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { deleteAccountData } from "@/lib/delete-account.server";
import { emailConfigured, sendEmail } from "@/lib/email.server";
import {
  issueResetCode,
  linkEmployeeByVerifiedEmail,
  redeemResetCode,
} from "@/lib/password-reset.server";

const kindSchema = z.object({
  kind: z.enum(["auto", "factory", "buyer"]).optional(),
});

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
    // Never overwrites an existing link, and requires a verified email (Google
    // sign-in, or a completed email reset) — see linkEmployeeByVerifiedEmail.
    if (isEmail) await linkEmployeeByVerifiedEmail(sql, context.userId);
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

/** Always the caller's own account: the id comes from the session, never from input. */
export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => ({
    status: await deleteAccountData(await getSql(), context.userId),
  }));

const resetRequest = z.object({ email: z.string().min(3) });

export const requestPasswordReset = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => resetRequest.parse(input))
  .handler(async ({ data }) => {
    const email = data.email.trim().toLowerCase();
    // A mobile number has no channel we can send a code to yet, so there is no
    // way to prove who is asking. Reset stays off for these accounts until
    // SMS/WhatsApp delivery exists. Never show the code on screen instead.
    if (isPhoneEmail(email)) return { status: "phone_unsupported" as const };
    // On-screen codes are for the local PGLite sandbox only, never for an
    // environment holding real accounts.
    const localOnly = !process.env.DATABASE_URL && process.env.NODE_ENV !== "production";
    if (!emailConfigured() && !localOnly) return { status: "delivery_failed" as const };
    const issued = await issueResetCode(await getSql(), email);
    if (issued.status !== "issued") return { status: issued.status };
    const { code } = issued;
    if (!emailConfigured()) return { status: "sent" as const, devCode: code };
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
    // On a failed send, say so. Falling back to showing the code would reopen
    // the takeover this closes.
    return { status: sent ? ("sent" as const) : ("delivery_failed" as const) };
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
    if (isPhoneEmail(email) || !(await redeemResetCode(sql, email, data.code))) {
      return { ok: false as const, reason: "الكود غير صحيح أو انتهت صلاحيته. اطلب كود جديد." };
    }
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
    // The code reached this inbox, so the address is proven. Sign every device
    // out: a reset is what someone does after losing control of the account.
    await sql`update "user" set "emailVerified" = true, "updatedAt" = now() where id = ${userId}`;
    await sql`delete from "session" where "userId" = ${userId}`;
    return { ok: true as const };
  });
