// GET /api/search?q= — global search across products and verifications.

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSessionOr401 } from "@/lib/server/auth";
import { handleRouteError } from "@/lib/server/errors";
import { historyRow, serializeProduct } from "@/lib/server/serialize";
import { readInvoiceSnapshot, readProductSnapshot } from "@/lib/server/serialize";
import type { HistoryRow, ProductDTO } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(req.url);
    const query = (searchParams.get("q") ?? "").trim();
    if (!query) {
      return NextResponse.json({ products: [], verifications: [] });
    }

    const products = await db.product.findMany({
      where: {
        userId: auth.user.id,
        OR: [
          { name: { contains: query } },
          { brand: { contains: query } },
          { modelNumber: { contains: query } },
          { serialNumber: { contains: query } },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 5,
    });

    const records = await db.verificationRecord.findMany({
      where: { userId: auth.user.id },
      orderBy: { createdAt: "desc" },
      take: 60,
    });
    const lower = query.toLowerCase();
    const matching = records
      .filter((record) => {
        const invoice = readInvoiceSnapshot(record);
        const product = readProductSnapshot(record);
        return [
          product?.name ?? "",
          product?.brand ?? "",
          invoice?.invoiceNumber ?? "",
          invoice?.productName ?? "",
          invoice?.brand ?? "",
        ]
          .filter(Boolean)
          .some((value) => value.toLowerCase().includes(lower));
      })
      .slice(0, 5);

    const body: { products: ProductDTO[]; verifications: HistoryRow[] } = {
      products: products.map(serializeProduct),
      verifications: matching.map(historyRow),
    };
    return NextResponse.json(body);
  } catch (error) {
    return handleRouteError("GET /api/search", error);
  }
}
