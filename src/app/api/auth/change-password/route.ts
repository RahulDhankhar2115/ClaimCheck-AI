// POST /api/auth/change-password — rotate the owner password.
// Requires the current password; revokes every OTHER session afterwards.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  getClientInfo,
  isSameOrigin,
  logSecurityEvent,
  requireSessionOr401,
  verifyPassword,
  hashPassword,
} from "@/lib/server/auth";
import { rateLimit } from "@/lib/server/rate-limit";
import { jsonError, handleRouteError } from "@/lib/server/errors";

export const runtime = "nodejs";

const changeSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password.").max(128),
    newPassword: z
      .string()
      .min(8, "New password must be at least 8 characters.")
      .max(128, "New password must be at most 128 characters.")
      .refine((p) => /[a-zA-Z]/.test(p) && /\d/.test(p), {
        message: "New password needs at least one letter and one number.",
      }),
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: "The new password must be different from the current one.",
    path: ["newPassword"],
  });

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    if (!isSameOrigin(req)) {
      return jsonError(403, "Cross-origin request rejected.");
    }

    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;
    const session = auth;

    const info = getClientInfo(req);
    const limited = rateLimit(`change-pw:${info.ip}`, 5, 60 * 60 * 1000);
    if (!limited.ok) {
      await logSecurityEvent("rate.limited", info, session.user.email, { endpoint: "change-password" });
      return jsonError(429, "Too many password changes. Try again later.");
    }

    const body = await req.json().catch(() => null);
    const parsed = changeSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(400, parsed.error.issues[0]?.message ?? "Invalid password change details.");
    }
    const { currentPassword, newPassword } = parsed.data;

    const user = await db.user.findUnique({ where: { id: session.user.id } });
    if (!user || !verifyPassword(currentPassword, user.passwordHash)) {
      await logSecurityEvent("login.failed", info, session.user.email, { endpoint: "change-password" });
      return jsonError(401, "Your current password is incorrect.");
    }

    await db.user.update({
      where: { id: user.id },
      data: { passwordHash: hashPassword(newPassword) },
    });

    // Revoke every session except the one performing the change.
    await db.session.updateMany({
      where: { userId: user.id, id: { not: session.sessionId } },
      data: { revokedAt: new Date() },
    });

    await logSecurityEvent("password.changed", info, session.user.email, {
      otherSessionsRevoked: true,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleRouteError("POST /api/auth/change-password", error);
  }
}
