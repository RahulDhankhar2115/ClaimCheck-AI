// POST /api/auth/logout — revoke the current session and clear the cookie.

import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE,
  getClientInfo,
  isSameOrigin,
  logSecurityEvent,
  requireSession,
  revokeSessionByToken,
} from "@/lib/server/auth";
import { jsonError, handleRouteError } from "@/lib/server/errors";

export const runtime = "nodejs";

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    if (!isSameOrigin(req)) {
      return jsonError(403, "Cross-origin request rejected.");
    }

    const info = getClientInfo(req);
    const token = req.cookies.get(SESSION_COOKIE)?.value;
    const session = token ? await requireSession(req) : null;

    const response = NextResponse.json({ ok: true });
    if (token) {
      await revokeSessionByToken(token, req, response);
    }
    if (session) {
      await logSecurityEvent("logout", info, session.user.email);
    }
    return response;
  } catch (error) {
    return handleRouteError("POST /api/auth/logout", error);
  }
}
