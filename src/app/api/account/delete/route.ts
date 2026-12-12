// POST /api/account/delete — permanently delete the signed-in account and ALL
// its data (files, invoices, products, warranties, reports, notifications,
// sessions). Requires the current password; rate-limited; CSRF-guarded.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  getClientInfo,
  isSameOrigin,
  logSecurityEvent,
  requireSession,
  verifyPassword,
  SESSION_COOKIE,
  revokeSessionByToken,
} from "@/lib/server/auth";
import { rateLimit } from "@/lib/server/rate-limit";
import { jsonError, handleRouteError } from "@/lib/server/errors";
import { deleteStoredFile } from "@/lib/server/storage";

export const runtime = "nodejs";

const deleteSchema = z.object({ password: z.string().min(1).max(128) });

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    if (!isSameOrigin(req)) {
      return jsonError(403, "Cross-origin request rejected.");
    }

    const session = await requireSession(req);
    if (!session) {
      return jsonError(401, "Sign in to manage your account.");
    }

    const info = getClientInfo(req);
    const limited = rateLimit(`account-delete:${session.user.id}:${info.ip}`, 3, 60 * 60 * 1000);
    if (!limited.ok) {
      return jsonError(429, "Too many attempts. Try again later.");
    }

    const body = await req.json().catch(() => null);
    const parsed = deleteSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(400, "Enter your password to confirm account deletion.");
    }

    // Password re-verification — deletion must never happen on a stale click.
    const user = await db.user.findUnique({ where: { id: session.user.id } });
    if (!user) {
      return jsonError(404, "Account not found.");
    }
    if (!verifyPassword(parsed.data.password, user.passwordHash)) {
      await logSecurityEvent("account.delete.denied", info, user.email, {
        reason: "wrong password",
      });
      return jsonError(403, "Incorrect password — account deletion cancelled.");
    }

    // Collect every stored file owned by this account before cascading.
    const [invoices, products] = await Promise.all([
      db.invoice.findMany({ where: { userId: user.id }, select: { filePath: true } }),
      db.product.findMany({ where: { userId: user.id }, select: { productImage: true } }),
    ]);
    const files = [
      ...invoices.map((invoice) => invoice.filePath),
      ...products
        .map((product) => product.productImage)
        .filter((name): name is string => Boolean(name)),
    ];

    // Cascade delete: relations use onDelete: Cascade, so removing the user
    // removes products, invoices, warranties, verifications, notifications
    // and audit entries tied to this account.
    await db.user.delete({ where: { id: user.id } });

    // Remove files only after rows are gone (files may be shared never — each
    // belongs to exactly one account).
    for (const file of files) await deleteStoredFile(file);

    await logSecurityEvent("account.deleted", info, user.email, {
      invoices: invoices.length,
      products: products.length,
    });

    // Revoke the current session (row + cookie) — the user row (and with it
    // all remaining sessions) is already gone via cascade.
    const response = NextResponse.json({ ok: true, deleted: true });
    const token = req.cookies.get(SESSION_COOKIE)?.value;
    if (token) {
      try {
        await revokeSessionByToken(token, req, response);
      } catch {
        // Session rows were already cascade-deleted — cookie clearing still applies.
        response.cookies.set(SESSION_COOKIE, "", {
          httpOnly: true,
          sameSite: req.nextUrl.protocol === "https:" ? "none" : "lax",
          secure: req.nextUrl.protocol === "https:",
          maxAge: 0,
          path: "/",
        });
      }
    }
    return response;
  } catch (error) {
    return handleRouteError("POST /api/account/delete", error);
  }
}
