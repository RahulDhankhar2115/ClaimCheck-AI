// GET/PUT /api/settings — the authenticated owner's application settings.

import { NextRequest, NextResponse } from "next/server";
import { jsonError, handleRouteError } from "@/lib/server/errors";
import { requireSessionOr401 } from "@/lib/server/auth";
import { getAppSettings, saveAppSettings } from "@/lib/server/settings";
import type { AppSettings } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const settings: AppSettings = await getAppSettings(auth.user.id);
    return NextResponse.json(settings);
  } catch (error) {
    return handleRouteError("GET /api/settings", error);
  }
}

export async function PUT(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return jsonError(400, "A JSON body with the settings to update is required.");
    }
    const settings = await saveAppSettings(body, auth.user.id);
    return NextResponse.json(settings);
  } catch (error) {
    return handleRouteError("PUT /api/settings", error);
  }
}
