// GET /api/auth/events — recent security activity for the signed-in account
// (sign-ins, failures, lockouts, password changes, rate-limited hits...).

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSessionOr401 } from "@/lib/server/auth";
import { handleRouteError } from "@/lib/server/errors";
import type { SecurityEventDTO } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;
    const session = auth;

    const { searchParams } = new URL(req.url);
    const limitParam = Number(searchParams.get("limit") ?? "50");
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(1, Math.floor(limitParam)), 100) : 50;

    const rows = await db.securityEvent.findMany({
      where: { email: session.user.email },
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    const events: SecurityEventDTO[] = rows.map((row) => ({
      id: row.id,
      type: row.type,
      ip: row.ip ?? "local",
      createdAt: row.createdAt.toISOString(),
      details: (row.details as Record<string, unknown> | null) ?? {},
    }));

    return NextResponse.json({ events });
  } catch (error) {
    return handleRouteError("GET /api/auth/events", error);
  }
}
