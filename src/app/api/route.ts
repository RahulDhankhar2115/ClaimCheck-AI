// ClaimCheck AI — health / readiness check.
// Used to verify the service and database are up (replaces the old scaffold).

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const startedAt = Date.now();
  let database: "connected" | "unavailable" = "connected";
  let counts: {
    products: number;
    verifications: number;
    warranties: number;
    unreadNotifications: number;
  } | null = null;

  // Guests see the same health payload but without row counts.
  const session = await requireSession(req).catch(() => null);

  try {
    const [products, verifications, warranties, unreadNotifications] = await Promise.all([
      db.product.count(),
      db.verificationRecord.count(),
      db.warrantyRecord.count(),
      db.notification.count({ where: { read: false } }),
    ]);
    counts = { products, verifications, warranties, unreadNotifications };
  } catch {
    database = "unavailable";
  }

  const body = {
    status: database === "connected" ? "ok" : "degraded",
    service: "ClaimCheck AI",
    version: "1.0.0",
    database,
    counts,
    tookMs: Date.now() - startedAt,
    timestamp: new Date().toISOString(),
  };

  return NextResponse.json(
    session ? body : { ...body, counts: null, authenticated: false }
  );
}
