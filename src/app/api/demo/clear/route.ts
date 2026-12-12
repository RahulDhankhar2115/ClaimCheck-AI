// POST /api/demo/clear — remove only demo records (the signed-in user's workspace).

import { NextRequest, NextResponse } from "next/server";
import { requireSessionOr401 } from "@/lib/server/auth";
import { handleRouteError } from "@/lib/server/errors";
import { clearDemoData } from "@/lib/server/demo";

export const runtime = "nodejs";

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const result = await clearDemoData(auth.user.id);
    return NextResponse.json(result);
  } catch (error) {
    return handleRouteError("POST /api/demo/clear", error);
  }
}
