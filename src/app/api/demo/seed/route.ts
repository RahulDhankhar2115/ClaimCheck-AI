// POST /api/demo/seed — seed demo data (the signed-in user's workspace only).

import { NextRequest, NextResponse } from "next/server";
import { handleRouteError } from "@/lib/server/errors";
import { requireSessionOr401 } from "@/lib/server/auth";
import { seedDemoData } from "@/lib/server/demo";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const result = await seedDemoData(auth.user.id);
    return NextResponse.json(result);
  } catch (error) {
    return handleRouteError("POST /api/demo/seed", error);
  }
}
