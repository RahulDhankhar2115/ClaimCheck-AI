// POST /api/verification/analyze — run the verification engine on the
// user-confirmed invoice + product details.

import { NextRequest, NextResponse } from "next/server";
import { jsonError, handleRouteError } from "@/lib/server/errors";
import { requireSessionOr401 } from "@/lib/server/auth";
import { runVerification } from "@/lib/server/verification-service";
import type { AnalyzePayload } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const payload = (await req.json().catch(() => null)) as AnalyzePayload | null;
    if (!payload || typeof payload !== "object") {
      return jsonError(400, "A JSON body with invoice and product details is required.");
    }
    const outcome = await runVerification(payload, { userId: auth.user.id });
    return NextResponse.json(outcome.report);
  } catch (error) {
    return handleRouteError("POST /api/verification/analyze", error);
  }
}
