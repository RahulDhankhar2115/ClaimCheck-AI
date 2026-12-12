// GET/PUT/DELETE /api/products/[id] — single product CRUD.

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSessionOr401 } from "@/lib/server/auth";
import { jsonError, handleRouteError } from "@/lib/server/errors";
import { getProduct, updateProductFromInput } from "@/lib/server/products";
import { logAudit } from "@/lib/server/audit";
import { deleteStoredFile } from "@/lib/server/storage";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(
  req: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const { id } = await context.params;
    const product = await getProduct(id, auth.user.id);
    return NextResponse.json(product);
  } catch (error) {
    return handleRouteError("GET /api/products/[id]", error);
  }
}

export async function PUT(
  req: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const { id } = await context.params;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return jsonError(400, "A JSON body with the product details is required.");
    }
    const product = await updateProductFromInput(id, body, auth.user.id);
    return NextResponse.json(product);
  } catch (error) {
    return handleRouteError("PUT /api/products/[id]", error);
  }
}

export async function DELETE(
  req: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const { id } = await context.params;
    const product = await db.product.findFirst({ where: { id, userId: auth.user.id } });
    if (!product) {
      return jsonError(404, "Product not found.");
    }
    if (product.productImage) {
      await deleteStoredFile(product.productImage);
    }
    await db.product.delete({ where: { id } });
    await logAudit("product.delete", "Product", id, { name: product.name }, auth.user.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleRouteError("DELETE /api/products/[id]", error);
  }
}
