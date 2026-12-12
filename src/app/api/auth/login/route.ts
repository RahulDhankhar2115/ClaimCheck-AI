// POST /api/auth/login — password sign-in with rate limiting, lockout and
// uniform error responses (no user enumeration).

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  MAX_FAILED_ATTEMPTS,
  LOCKOUT_MS,
  burnDummyVerify,
  createSessionForUser,
  getClientInfo,
  isSameOrigin,
  logSecurityEvent,
  normalizeEmail,
  serializeUser,
  verifyPassword,
} from "@/lib/server/auth";
import { rateLimit } from "@/lib/server/rate-limit";
import { jsonError, handleRouteError } from "@/lib/server/errors";

export const runtime = "nodejs";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(200),
  password: z.string().min(1, "Enter your password.").max(128),
});

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    if (!isSameOrigin(req)) {
      return jsonError(403, "Cross-origin request rejected.");
    }

    const info = getClientInfo(req);
    const body = await req.json().catch(() => null);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(400, parsed.error.issues[0]?.message ?? "Invalid sign-in details.");
    }
    const { email, password } = parsed.data;
    const normalizedEmail = normalizeEmail(email);

    // Two buckets: coarse per-IP and fine per (IP + email) — a distributed
    // attacker still trips the per-IP limit; a targeted one trips the fine bucket.
    const ipLimited = rateLimit(`login:ip:${info.ip}`, 10, 15 * 60 * 1000);
    const pairLimited = rateLimit(`login:pair:${info.ip}:${normalizedEmail}`, 5, 15 * 60 * 1000);
    if (!ipLimited.ok || !pairLimited.ok) {
      await logSecurityEvent("rate.limited", info, normalizedEmail, { endpoint: "login" });
      const retry = Math.max(ipLimited.retryAfterSec, pairLimited.retryAfterSec);
      return jsonError(429, `Too many sign-in attempts. Try again in ${Math.ceil(retry / 60)} minute(s).`);
    }

    const user = await db.user.findUnique({ where: { email: normalizedEmail } });

    // Unknown email → burn a scrypt cycle so timing cannot reveal account existence.
    if (!user) {
      burnDummyVerify(password);
      const fine = rateLimit(`login:email:${normalizedEmail}`, 5, 15 * 60 * 1000);
      await logSecurityEvent("login.failed", info, normalizedEmail, { reason: "unknown-email" });
      return jsonError(401, "Incorrect email or password.");
    }

    // Lockout window still active?
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
      await logSecurityEvent("login.locked", info, normalizedEmail, { minutes });
      return jsonError(
        429,
        `Account temporarily locked after too many failed attempts. Try again in ${minutes} minute(s).`
      );
    }

    if (!verifyPassword(password, user.passwordHash)) {
      const attempts = user.failedAttempts + 1;
      if (attempts >= MAX_FAILED_ATTEMPTS) {
        await db.user.update({
          where: { id: user.id },
          data: { failedAttempts: 0, lockedUntil: new Date(Date.now() + LOCKOUT_MS) },
        });
        await logSecurityEvent("login.locked", info, normalizedEmail, {
          attempts,
          lockMinutes: Math.round(LOCKOUT_MS / 60000),
        });
        return jsonError(
          429,
          `Too many failed attempts — account locked for ${Math.round(LOCKOUT_MS / 60000)} minutes.`
        );
      }
      await db.user.update({ where: { id: user.id }, data: { failedAttempts: attempts } });
      const left = MAX_FAILED_ATTEMPTS - attempts;
      await logSecurityEvent("login.failed", info, normalizedEmail, { attempts });
      return jsonError(
        401,
        `Incorrect email or password. ${left} attempt(s) left before a temporary lock.`
      );
    }

    // Success — reset counters and issue a session.
    await db.user.update({
      where: { id: user.id },
      data: { failedAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
    });

    const response = NextResponse.json({ user: serializeUser(user) });
    await createSessionForUser(user.id, req, response);
    await logSecurityEvent("login.success", info, normalizedEmail);
    return response;
  } catch (error) {
    return handleRouteError("POST /api/auth/login", error);
  }
}
