// ClaimCheck AI — server-side authentication core.
//
// Security design:
//  • Passwords: scrypt (node:crypto) with per-user 16-byte salt, timing-safe compare.
//    Only `scrypt$N$r$p$salt$hash` strings are persisted — never plaintext.
//  • Sessions: opaque 256-bit random tokens in a httpOnly cookie. The database
//    stores ONLY the SHA-256 digest, so a DB leak cannot be replayed as a login.
//  • Cookies: httpOnly + SameSite=None/Secure when the browser is on https
//    (required for the sandbox preview iframe, which is a third-party context),
//    SameSite=Lax for plain-http local traffic.
//  • CSRF: mutating methods verify the Origin header against Host AND
//    X-Forwarded-Host entries, tolerating proxy port normalization.
//  • Lockout: 5 consecutive failures lock the account for 15 minutes.
//  • No user enumeration: identical error messages whether the email exists or not.

import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { jsonError } from "@/lib/server/errors";
import { TRUSTED_ORIGINS } from "@/lib/server/app-origins";
import type { Prisma } from "@prisma/client";

export const SESSION_COOKIE = "claimcheck_session";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const SESSION_LAST_SEEN_REFRESH_MS = 60 * 1000; // throttle DB writes
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes

/* ------------------------------------------------------------------ */
/* Password hashing                                                    */
/* ------------------------------------------------------------------ */

const SCRYPT_N = 16384;
const SCRYPT_r = 8;
const SCRYPT_p = 1;
const SCRYPT_KEYLEN = 64;

/** Hash a password with scrypt → `scrypt$N$r$p$salt$hash` (base64 segments). */
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(password.normalize("NFKC"), salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_r,
    p: SCRYPT_p,
  });
  return [
    "scrypt",
    SCRYPT_N,
    SCRYPT_r,
    SCRYPT_p,
    salt.toString("base64"),
    derived.toString("base64"),
  ].join("$");
}

/** Constant-time password verification against a stored hash string. */
export function verifyPassword(password: string, stored: string): boolean {
  try {
    const parts = stored.split("$");
    if (parts.length !== 6 || parts[0] !== "scrypt") return false;
    const [, nStr, rStr, pStr, saltB64, hashB64] = parts;
    const N = Number(nStr);
    const r = Number(rStr);
    const p = Number(pStr);
    if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p)) return false;
    const salt = Buffer.from(saltB64, "base64");
    const expected = Buffer.from(hashB64, "base64");
    const derived = scryptSync(password.normalize("NFKC"), salt, expected.length, { N, r, p });
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/** Burn cycle used when the email is unknown so response timing stays uniform. */
const DUMMY_HASH = hashPassword(randomBytes(24).toString("hex"));
export function burnDummyVerify(password: string): boolean {
  return verifyPassword(password, DUMMY_HASH);
}

/* ------------------------------------------------------------------ */
/* Request helpers                                                     */
/* ------------------------------------------------------------------ */

export interface ClientInfo {
  ip: string;
  userAgent: string;
}

export function getClientInfo(req: NextRequest): ClientInfo {
  const fwd = req.headers.get("x-forwarded-for") ?? "";
  const ip =
    fwd.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "local";
  const userAgent = (req.headers.get("user-agent") ?? "unknown").slice(0, 512);
  return { ip, userAgent };
}

/**
 * CSRF guard for state-changing requests. Browsers attach an Origin header to
 * fetches; non-browser clients (curl) omit it and pass. Three signals are
 * used, strongest first:
 *
 *  1. Sec-Fetch-Site — set by the browser itself (a forbidden header that
 *     page JavaScript cannot spoof). "same-origin" proves the request was
 *     initiated by a page served from this very origin, even when every
 *     reverse-proxy hop rewrites Host to an internal hostname.
 *  2. The app's trusted external origins (the sandbox preview domain), for
 *     proxy chains that strip Fetch Metadata headers.
 *  3. Origin vs Host / X-Forwarded-Host comparison with port-normalization
 *     tolerance — the classic check, covering direct localhost access.
 *
 * Returns true when the request is safe to proceed.
 */
export function isSameOrigin(req: NextRequest): boolean {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;
  const origin = req.headers.get("origin");
  if (!origin) return true; // not a browser-triggered cross-site request
  try {
    // 1) Fetch Metadata: browser-grounded, unspoofable by attacker pages.
    const fetchSite = req.headers.get("sec-fetch-site");
    // "none" (address-bar/direct navigation) cannot be arranged by an
    // attacker page; "same-site" can (sibling subdomain) and stays rejected.
    if (fetchSite === "same-origin" || fetchSite === "none") return true;

    const originUrl = new URL(origin);
    const originHost = originUrl.host.toLowerCase(); // hostname[:port]
    const originHostname = originUrl.hostname.toLowerCase(); // hostname only

    // 2) The deployment's own external origins (proxy rewrites Host).
    if (
      TRUSTED_ORIGINS.some((trusted) => {
        try {
          return new URL(trusted).host.toLowerCase() === originHost;
        } catch {
          return false;
        }
      })
    ) {
      return true;
    }

    // 3) Classic host comparison (proxy-aware, multi-value XFH, port-tolerant).
    const candidates: string[] = [];
    for (const headerName of ["x-forwarded-host", "host"]) {
      const raw = req.headers.get(headerName);
      if (!raw) continue;
      for (const entry of raw.split(",")) {
        const value = entry.trim().toLowerCase();
        if (value) candidates.push(value);
      }
    }

    const allowed =
      candidates.includes(originHost) ||
      candidates.some((candidate) => candidate.split(":")[0] === originHostname);
    if (!allowed) {
      // Diagnosable from dev.log if a proxy chain ever changes again.
      console.error(
        `[csrf] rejected: origin=${origin} host=${req.headers.get("host")} xfh=${req.headers.get("x-forwarded-host")} sfs=${fetchSite}`
      );
    }
    return allowed;
  } catch {
    console.error(`[csrf] rejected: unparseable origin=${origin}`);
    return false;
  }
}

/**
 * Cookie SameSite/Secure attributes. The app is served inside the sandbox
 * preview iframe, where SameSite=Lax cookies are third-party and get blocked
 * by modern browsers — SameSite=None + Secure keeps the session working in
 * that context. The scheme is taken from the browser's own Origin header
 * (proxy hops may rewrite X-Forwarded-Proto to the internal hop's scheme);
 * plain-http local traffic keeps SameSite=Lax because None without Secure
 * is rejected outright by browsers.
 */
function cookieSameSiteAttr(req: NextRequest): string {
  let proto = "";
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      proto = new URL(origin).protocol.replace(":", "");
    } catch {
      proto = "";
    }
  }
  if (!proto) {
    proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "";
  }
  return proto === "https" ? " SameSite=None; Secure;" : " SameSite=Lax;";
}

/* ------------------------------------------------------------------ */
/* Security event log                                                  */
/* ------------------------------------------------------------------ */

export type SecurityEventType =
  | "register"
  | "login.success"
  | "login.failed"
  | "login.locked"
  | "logout"
  | "password.changed"
  | "session.revoked"
  | "rate.limited"
  | "account.deleted"
  | "account.delete.denied";

export async function logSecurityEvent(
  type: SecurityEventType,
  info: ClientInfo,
  email?: string,
  details?: Record<string, unknown>
): Promise<void> {
  try {
    await db.securityEvent.create({
      data: {
        type,
        email: email ?? null,
        ip: info.ip,
        userAgent: info.userAgent,
        details: details ? ({ ...details } as Prisma.InputJsonValue) : undefined,
      },
    });
  } catch (error) {
    // Logging must never break the request path.
    console.error("security event log failed:", error instanceof Error ? error.message : error);
  }
}

/* ------------------------------------------------------------------ */
/* Sessions                                                            */
/* ------------------------------------------------------------------ */

export interface AuthedUser {
  id: string;
  email: string;
  name: string | null;
  role: string;
  createdAt: Date;
  lastLoginAt: Date | null;
}

export interface AuthedSession {
  sessionId: string;
  user: AuthedUser;
}

function toAuthedUser(user: {
  id: string;
  email: string;
  name: string | null;
  role: string;
  createdAt: Date;
  lastLoginAt: Date | null;
}): AuthedUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function buildSessionCookie(token: string, req: NextRequest, maxAgeSec: number): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly;${cookieSameSiteAttr(req)} Max-Age=${maxAgeSec}`;
}

function buildClearCookie(req: NextRequest): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly;${cookieSameSiteAttr(req)} Max-Age=0`;
}

/** Create a fresh session for `userId` and set the session cookie on the response. */
export async function createSessionForUser(
  userId: string,
  req: NextRequest,
  response: NextResponse
): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const info = getClientInfo(req);
  const now = new Date();

  await db.session.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      userAgent: info.userAgent,
      ip: info.ip,
      createdAt: now,
      lastSeenAt: now,
      expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
    },
  });

  response.headers.append("set-cookie", buildSessionCookie(token, req, SESSION_TTL_MS / 1000));

  // Opportunistic cleanup of long-dead rows.
  const staleRevokedBefore = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  void db.session
    .deleteMany({
      where: {
        OR: [{ expiresAt: { lt: now } }, { revokedAt: { lt: staleRevokedBefore } }],
      },
    })
    .catch(() => undefined);
}

/** Revoke a session by its raw token and clear the cookie. */
export async function revokeSessionByToken(token: string, req: NextRequest, response: NextResponse): Promise<void> {
  try {
    await db.session.updateMany({
      where: { tokenHash: hashToken(token) },
      data: { revokedAt: new Date() },
    });
  } catch {
    // revocation is best-effort; the cookie clear below forces sign-out anyway
  }
  response.headers.append("set-cookie", buildClearCookie(req));
}

/**
 * Validate the request's session against the database.
 * Returns null when missing, expired or revoked.
 */
export async function requireSession(req: NextRequest): Promise<AuthedSession | null> {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token || token.length < 20) return null;

  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });

  if (!session || session.revokedAt || session.expiresAt.getTime() < Date.now()) {
    return null;
  }

  const now = Date.now();
  // Sliding expiry + throttled lastSeen refresh (avoid a write on every request).
  if (now - session.lastSeenAt.getTime() > SESSION_LAST_SEEN_REFRESH_MS) {
    void db.session
      .update({
        where: { id: session.id },
        data: { lastSeenAt: new Date(now), expiresAt: new Date(now + SESSION_TTL_MS) },
      })
      .catch(() => undefined);
  }

  return { sessionId: session.id, user: toAuthedUser(session.user) };
}

/** Route guard: returns the session, or a 401/403 response for unauthenticated callers. */
export async function requireSessionOr401(req: NextRequest): Promise<AuthedSession | NextResponse> {
  if (!isSameOrigin(req)) {
    return jsonError(403, "Cross-origin request rejected.");
  }
  const session = await requireSession(req);
  if (!session) {
    return jsonError(401, "Authentication required. Please sign in to continue.");
  }
  return session;
}

/* ------------------------------------------------------------------ */
/* Public serializers                                                  */
/* ------------------------------------------------------------------ */

export function serializeUser(user: AuthedUser): { id: string; email: string; name: string; role: string; createdAt: string; lastLoginAt: string | null } {
  return {
    id: user.id,
    email: user.email,
    name: user.name ?? user.email.split("@")[0],
    role: user.role,
    createdAt: user.createdAt.toISOString(),
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
  };
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}
