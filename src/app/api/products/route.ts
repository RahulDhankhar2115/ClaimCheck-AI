// GET /api/products?query=&category= — list products.
// POST /api/products — create a product.

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSessionOr401 } from "@/lib/server/auth";
import { jsonError, handleRouteError } from "@/lib/server/errors";
import { createProductFromInput } from "@/lib/server/products";
import { serializeProduct } from "@/lib/server/serialize";
import type { ProductDTO } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(req.url);
    const query = (searchParams.get("query") ?? "").trim();
    const category = (searchParams.get("category") ?? "").trim();

    const products = await db.product.findMany({
      where: {
        userId: auth.user.id,
        ...(query
          ? {
              OR: [
                { name: { contains: query } },
                { brand: { contains: query } },
                { modelNumber: { contains: query } },
                { serialNumber: { contains: query } },
              ],
            }
          : {}),
        ...(category ? { category } : {}),
      },
      orderBy: { createdAt: "desc" },
    });

    const items: ProductDTO[] = products.map(serializeProduct);
    return NextResponse.json(items);
  } catch (error) {
    return handleRouteError("GET /api/products", error);
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return jsonError(400, "A JSON body with the product details is required.");
    }
    const product = await createProductFromInput(body, auth.user.id);
    return NextResponse.json(product);
  } catch (error) {
    return handleRouteError("POST /api/products", error);
  }
}
