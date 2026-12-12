// POST /api/notifications/scan — create warranty-expiry warnings.

import { NextRequest, NextResponse } from "next/server";
import { handleRouteError } from "@/lib/server/errors";
import { requireSessionOr401 } from "@/lib/server/auth";
import { scanExpiringWarranties } from "@/lib/server/notifications";
import { getAppSettings } from "@/lib/server/settings";

export const runtime = "nodejs";

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const settings = await getAppSettings(auth.user.id);
    const created = await scanExpiringWarranties(
      auth.user.id,
      settings.notifications.expiryThresholdDays
    );
    return NextResponse.json({ created });
  } catch (error) {
    return handleRouteError("POST /api/notifications/scan", error);
  }
}
