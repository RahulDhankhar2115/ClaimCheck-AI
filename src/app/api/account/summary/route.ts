// GET /api/account/summary — the signed-in user's account + workspace stats.
// Powers the advanced Settings "Account & storage" section.

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSessionOr401 } from "@/lib/server/auth";
import { handleRouteError } from "@/lib/server/errors";

export const runtime = "nodejs";

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const [
      products,
      invoices,
      verifications,
      warranties,
      notifications,
      unreadNotifications,
      sessions,
    ] = await Promise.all([
      db.product.count({ where: { userId: auth.user.id } }),
      db.invoice.findMany({
        where: { userId: auth.user.id },
        select: { fileSize: true },
      }),
      db.verificationRecord.count({ where: { userId: auth.user.id } }),
      db.warrantyRecord.count({ where: { userId: auth.user.id } }),
      db.notification.count({ where: { userId: auth.user.id } }),
      db.notification.count({ where: { userId: auth.user.id, read: false } }),
      db.session.count({
        where: { userId: auth.user.id, revokedAt: null, expiresAt: { gt: new Date() } },
      }),
    ]);

    const documentBytes = invoices.reduce((sum, invoice) => sum + (invoice.fileSize ?? 0), 0);

    return NextResponse.json({
      account: {
        id: auth.user.id,
        email: auth.user.email,
        name: auth.user.name,
        role: auth.user.role,
        createdAt: auth.user.createdAt,
        lastLoginAt: auth.user.lastLoginAt,
      },
      workspace: {
        products,
        invoices: invoices.length,
        verifications,
        warranties,
        notifications,
        unreadNotifications,
        documentBytes,
        activeSessions: sessions,
      },
    });
  } catch (error) {
    return handleRouteError("GET /api/account/summary", error);
  }
}
