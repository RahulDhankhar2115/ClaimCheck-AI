// GET /api/dashboard/summary — aggregate dashboard metrics.

import { NextRequest, NextResponse } from "next/server";
import { requireSessionOr401 } from "@/lib/server/auth";
import { handleRouteError } from "@/lib/server/errors";
import { getDashboardSummary } from "@/lib/server/dashboard";

export const runtime = "nodejs";

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const summary = await getDashboardSummary(auth.user.id);
    return NextResponse.json(summary);
  } catch (error) {
    return handleRouteError("GET /api/dashboard/summary", error);
  }
}
