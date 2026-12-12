// GET /api/warranties?status=&sort=&productId= — warranty list with live status.

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSessionOr401 } from "@/lib/server/auth";
import { jsonError, handleRouteError } from "@/lib/server/errors";
import { liveStatus } from "@/lib/server/warranty";
import type { WarrantyDTO } from "@/lib/types";

export const runtime = "nodejs";

const DAY_MS = 86_400_000;

const STATUS_FILTERS = new Set(["active", "expired", "upcoming"]);
const SORTS = new Set(["expiry-asc", "expiry-desc", "purchase-desc"]);

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(req.url);
    const status = (searchParams.get("status") ?? "").trim();
    const sort = (searchParams.get("sort") ?? "expiry-asc").trim();
    const productId = (searchParams.get("productId") ?? "").trim();

    if (status && !STATUS_FILTERS.has(status)) {
      return jsonError(400, "Invalid status filter. Use active, expired or upcoming.");
    }
    if (!SORTS.has(sort)) {
      return jsonError(400, "Invalid sort. Use expiry-asc, expiry-desc or purchase-desc.");
    }

    const records = await db.warrantyRecord.findMany({
      where: {
        userId: auth.user.id,
        ...(productId ? { productId } : {}),
      },
      include: { product: true },
    });

    const items: WarrantyDTO[] = records
      .map((record) => {
        const statusNow = liveStatus(record.startDate, record.endDate);
        return {
          id: record.id,
          productId: record.productId,
          productName: record.product.name,
          brand: record.product.brand,
          startDate: record.startDate.toISOString(),
          endDate: record.endDate.toISOString(),
          durationMonths: record.durationMonths,
          warrantyType: record.warrantyType,
          status: statusNow,
          daysRemaining: Math.ceil((record.endDate.getTime() - Date.now()) / DAY_MS),
          isDemo: record.isDemo,
        } satisfies WarrantyDTO;
      })
      .filter((item) => (status ? item.status === status : true))
      .sort((a, b) => {
        switch (sort) {
          case "expiry-desc":
            return new Date(b.endDate).getTime() - new Date(a.endDate).getTime();
          case "purchase-desc":
            return new Date(b.startDate).getTime() - new Date(a.startDate).getTime();
          default:
            return new Date(a.endDate).getTime() - new Date(b.endDate).getTime();
        }
      });

    return NextResponse.json(items);
  } catch (error) {
    return handleRouteError("GET /api/warranties", error);
  }
}
