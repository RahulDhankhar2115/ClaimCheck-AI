/**
 * The external origins this deployment is legitimately served from — the
 * sandbox preview domain. The reverse-proxy chain in front of the app
 * rewrites Host/X-Forwarded-Host to an internal compute-node hostname
 * (e.g. ws-….fcapp.run), so a pure Host-based CSRF comparison cannot
 * recognize the app's own public origin. Origins listed here are treated
 * as first-party by the CSRF guard.
 *
 * Keep in sync with `allowedDevOrigins` in next.config.ts (that copy is
 * needed for the dev server's own origin check; this copy is the runtime
 * trust anchor for the API layer).
 */
export const TRUSTED_ORIGINS: readonly string[] = [
  "https://preview-chat-6117717c-1c0b-41eb-95e7-08b06787df37.space-z.ai",
];
