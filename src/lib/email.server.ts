/**
 * Real transactional email (Phase 4 of the roadmap: "إيميلات وإشعارات حقيقية").
 *
 * Off by default — falls back to a no-op (the caller decides what to show the
 * user instead, e.g. displaying a code on-screen) when `RESEND_API_KEY` isn't
 * set, so dev/preview keeps working without any email provider configured.
 *
 * Sender: uses `EMAIL_FROM` if set, otherwise Resend's shared sandbox address
 * (`onboarding@resend.dev`), which works immediately but has lower
 * deliverability and a plainer "from" name. Once `san3fimasr.com`'s sending
 * domain is verified in the Resend dashboard (SPF/DKIM DNS records — same
 * place as the site's own DNS at GoDaddy), set
 * `EMAIL_FROM="صنع في مصر <noreply@san3fimasr.com>"` for a properly branded,
 * better-deliverability sender.
 *
 * NEVER import this from client code — `*.server.*` files are hard-blocked
 * from the client bundle by the build (see the RBAC PR's note on this), and
 * this one additionally touches the Resend API key.
 */
import { Resend } from "resend";

let client: Resend | null | undefined;

/** Lazily constructed; `undefined` key -> `null` client (feature off). */
function getClient(): Resend | null {
  if (client !== undefined) return client;
  const apiKey = process.env.RESEND_API_KEY?.trim();
  client = apiKey ? new Resend(apiKey) : null;
  return client;
}

/** True when a real email provider is configured (vs. the on-screen dev fallback). */
export function emailConfigured(): boolean {
  return getClient() !== null;
}

/**
 * Sends a transactional email. Returns `true` if actually sent, `false` if
 * email isn't configured (caller should fall back to its own dev-mode path)
 * or the provider call failed (logged, never thrown — a flaky email provider
 * must not break the request that triggered it, e.g. registration).
 */
export async function sendEmail(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<boolean> {
  const resend = getClient();
  if (!resend) return false;
  const from = process.env.EMAIL_FROM?.trim() || "San3fiMasr <onboarding@resend.dev>";
  try {
    const result = await resend.emails.send({
      from,
      to: params.to,
      subject: params.subject,
      html: params.html,
    });
    if (result.error) {
      console.error("[email] Resend rejected the send:", result.error);
      return false;
    }
    return true;
  } catch (error) {
    console.error("[email] send failed:", error);
    return false;
  }
}
