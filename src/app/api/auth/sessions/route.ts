// GET /api/auth/sessions — active sessions for the signed-in account,
// with the current session flagged and a friendly device label.

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSessionOr401 } from "@/lib/server/auth";
import { handleRouteError } from "@/lib/server/errors";
import type { SessionDTO } from "@/lib/types";

export const runtime = "nodejs";

/** Compact browser/OS label from a UA string (heuristic, display only). */
function parseUserAgent(ua: string): { browser: string; os: string } {
  const browser =
    /edg\//i.test(ua) ? "Edge"
    : /opr\/|opera/i.test(ua) ? "Opera"
    : /chrome|crios/i.test(ua) ? "Chrome"
    : /firefox|fxios/i.test(ua) ? "Firefox"
    : /safari/i.test(ua) ? "Safari"
    : /electron/i.test(ua) ? "Electron"
    : "Unknown browser";

  const os =
    /windows/i.test(ua) ? "Windows"
    : /android/i.test(ua) ? "Android"
    : /iphone|ipad|ipod/i.test(ua) ? "iOS"
    : /mac os x|macintosh/i.test(ua) ? "macOS"
    : /linux/i.test(ua) ? "Linux"
    : "Unknown OS";

  return { browser, os };
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;
    const session = auth;

    const rows = await db.session.findMany({
      where: {
        userId: session.user.id,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { lastSeenAt: "desc" },
    });

    const sessions: SessionDTO[] = rows.map((row) => {
      const { browser, os } = parseUserAgent(row.userAgent ?? "");
      return {
        id: row.id,
        browser,
        os,
        ip: row.ip ?? "local",
        createdAt: row.createdAt.toISOString(),
        lastSeenAt: row.lastSeenAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
        current: row.id === session.sessionId,
      };
    });

    return NextResponse.json({ sessions, currentId: session.sessionId });
  } catch (error) {
    return handleRouteError("GET /api/auth/sessions", error);
  }
}
