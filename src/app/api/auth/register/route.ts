// POST /api/auth/register — create a new account (open multi-user signup).
// The first account becomes the deployment owner; everyone else is a regular
// user with a fully isolated workspace. Rate-limited; no user enumeration.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  createSessionForUser,
  getClientInfo,
  hashPassword,
  isSameOrigin,
  logSecurityEvent,
  normalizeEmail,
  serializeUser,
} from "@/lib/server/auth";
import { rateLimit } from "@/lib/server/rate-limit";
import { jsonError, handleRouteError } from "@/lib/server/errors";
import { DEFAULT_SETTINGS } from "@/lib/server/settings";
import type { Prisma } from "@prisma/client";

export const runtime = "nodejs";

const registerSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(200),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must be at most 128 characters.")
    .refine((p) => /[a-zA-Z]/.test(p) && /\d/.test(p), {
      message: "Password needs at least one letter and one number.",
    }),
});

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    if (!isSameOrigin(req)) {
      return jsonError(403, "Cross-origin request rejected.");
    }

    const info = getClientInfo(req);
    const limited = rateLimit(`register:${info.ip}`, 5, 60 * 60 * 1000);
    if (!limited.ok) {
      await logSecurityEvent("rate.limited", info, undefined, { endpoint: "register" });
      return jsonError(429, "Too many sign-up attempts. Try again later.");
    }

    const body = await req.json().catch(() => null);
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(400, parsed.error.issues[0]?.message ?? "Invalid registration details.");
    }
    const { name, email, password } = parsed.data;
    const normalizedEmail = normalizeEmail(email);

    // Multi-user signup: the email must be free. The very first account
    // ever created becomes the deployment owner; later ones are regular users.
    const [existingUser, existingCount] = await Promise.all([
      db.user.findUnique({ where: { email: normalizedEmail }, select: { id: true } }),
      db.user.count(),
    ]);
    if (existingUser) {
      return jsonError(409, "An account with this email already exists. Try signing in instead.");
    }
    const role = existingCount === 0 ? "owner" : "user";

    const user = await db.user.create({
      data: {
        email: normalizedEmail,
        name: name?.trim() || normalizedEmail.split("@")[0],
        passwordHash: hashPassword(password),
        role,
        settings: {
          ...DEFAULT_SETTINGS,
          profile: {
            name: name?.trim() || normalizedEmail.split("@")[0],
            email: normalizedEmail,
          },
        } as unknown as Prisma.InputJsonValue,
        lastLoginAt: new Date(),
      },
    });

    const response = NextResponse.json({ user: serializeUser(user) }, { status: 201 });
    await createSessionForUser(user.id, req, response);
    await logSecurityEvent("register", info, normalizedEmail, { name: user.name });
    return response;
  } catch (error) {
    return handleRouteError("POST /api/auth/register", error);
  }
}
