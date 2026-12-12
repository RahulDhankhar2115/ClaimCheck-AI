// DELETE /api/auth/sessions/[id] — revoke one of the account's sessions.
// The current session is refused (sign out instead) so users don't lock
// themselves out mid-action.

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getClientInfo, isSameOrigin, logSecurityEvent, requireSessionOr401 } from "@/lib/server/auth";
import { jsonError, handleRouteError } from "@/lib/server/errors";

export const runtime = "nodejs";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    if (!isSameOrigin(req)) {
      return jsonError(403, "Cross-origin request rejected.");
    }

    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;
    const session = auth;

    const { id } = await params;
    if (!/^[a-zA-Z0-9]+$/.test(id)) {
      return jsonError(400, "Invalid session id.");
    }

    const target = await db.session.findUnique({ where: { id } });
    if (!target || target.userId !== session.user.id) {
      return jsonError(404, "Session not found.");
    }
    if (target.revokedAt || target.expiresAt.getTime() < Date.now()) {
      return jsonError(410, "This session is already signed out.");
    }
    if (id === session.sessionId) {
      return jsonError(400, "Use sign out for the current session.");
    }

    await db.session.update({ where: { id }, data: { revokedAt: new Date() } });
    await logSecurityEvent("session.revoked", getClientInfo(req), session.user.email, {
      revokedSessionId: id,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleRouteError("DELETE /api/auth/sessions/[id]", error);
  }
}
