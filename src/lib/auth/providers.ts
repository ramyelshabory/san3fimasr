/**
 * The upstream identity providers this app offers for sign-in (via the broker).
 *
 * Source of truth for BOTH the server (`server.ts`, one `genericOAuth` provider
 * per entry) and the client (`client.ts` / sign-in buttons). Kept in its own
 * dependency-free module so the client can import it without pulling the
 * server-only Better Auth instance (and `pg`) into the browser bundle.
 *
 * Each app federates to the shared **auth broker** (`GROK_AUTH_ISSUER`), which
 * holds the real Google/X secrets. The app never sees them — it only knows its
 * own per-app client id/secret and which upstream to ask the broker for (`idp`).
 *
 * To add an upstream (e.g. GitHub) once the broker supports it: add one entry
 * here (`{ providerId: "grok-github", idp: "github", label: "GitHub" }`). The
 * `providerId` is this app's local id and the OAuth callback path segment
 * (`/api/auth/oauth2/callback/<providerId>`); `idp` is the hint the broker reads
 * to pick the upstream (Better Auth's id for X is still `twitter`).
 */
export type GrokProvider = {
  /** This app's local provider id; also the callback path segment. */
  providerId: string;
  /** Upstream hint the broker forwards to (Better Auth social id). */
  idp: string;
  /** Human label for the sign-in button. */
  label: string;
};

export const GROK_PROVIDERS: readonly GrokProvider[] = [
  { providerId: "grok-google", idp: "google", label: "Google" },
  { providerId: "grok-x", idp: "twitter", label: "X" },
];

/**
 * True once this app has its OWN Google Cloud OAuth client registered
 * (`GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` on the server — see `server.ts`)
 * instead of relying on the shared Grok broker, which only ever accepts
 * `*.grok-sandbox.com` redirect URIs and therefore can never work on this
 * app's real production domains. A build-time flag (not the secret itself)
 * because the client needs to know which sign-in call to make; set
 * `VITE_GOOGLE_OAUTH_ENABLED=true` alongside the two server-only secrets once
 * they're added, or native Google sign-in stays off and the broker button
 * (which only works in the sandbox live preview) is used as before.
 */
export const nativeGoogleEnabled = import.meta.env.VITE_GOOGLE_OAUTH_ENABLED === "true";
