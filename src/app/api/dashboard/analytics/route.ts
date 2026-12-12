// GET /api/dashboard/analytics?from=&to= — analytics over a date range.

import { NextRequest, NextResponse } from "next/server";
import { requireSessionOr401 } from "@/lib/server/auth";
import { jsonError, handleRouteError } from "@/lib/server/errors";
import { getAnalytics } from "@/lib/server/dashboard";

export const runtime = "nodejs";

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(req.url);
    const fromRaw = searchParams.get("from");
    const toRaw = searchParams.get("to");

    const from = fromRaw ? new Date(fromRaw) : null;
    if (from && Number.isNaN(from.getTime())) {
      return jsonError(400, "Invalid 'from' date. Please use an ISO date string.");
    }
    const to = toRaw ? new Date(toRaw) : null;
    if (to && Number.isNaN(to.getTime())) {
      return jsonError(400, "Invalid 'to' date. Please use an ISO date string.");
    }

    const analytics = await getAnalytics(auth.user.id, from, to);
    return NextResponse.json(analytics);
  } catch (error) {
    return handleRouteError("GET /api/dashboard/analytics", error);
  }
}
