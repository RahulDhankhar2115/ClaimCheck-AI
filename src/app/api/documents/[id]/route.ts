// GET /api/documents/[id] — serve a stored document safely by DB lookup.
// Default: the invoice file for ?[id]. With ?type=product, the product image
// for ?id (or the path id). Files are never addressed by user-supplied paths.

import { readFile } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSessionOr401 } from "@/lib/server/auth";
import { jsonError, handleRouteError } from "@/lib/server/errors";
import { contentMimeType, resolveStoredFile } from "@/lib/server/storage";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

async function serveStoredFile(
  storedName: string | null,
  friendlyName: string
): Promise<NextResponse> {
  if (!storedName) {
    return jsonError(404, "The requested document has no stored file.");
  }
  const absolutePath = resolveStoredFile(storedName);
  if (!absolutePath) {
    return jsonError(404, "The requested document is not available.");
  }
  try {
    const buffer = await readFile(absolutePath);
    const extension = storedName.split(".").pop() ?? "";
    const mimeType = contentMimeType(
      (["pdf", "png", "jpg"].includes(extension) ? extension : "pdf") as
        | "pdf"
        | "png"
        | "jpg"
    );
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Length": String(buffer.length),
        "Content-Disposition": `inline; filename="${friendlyName.replace(/[^\w.\- ]+/g, "_")}"`,
      },
    });
  } catch {
    return jsonError(404, "The requested document is not available.");
  }
}

export async function GET(
  req: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const { id: pathId } = await context.params;
    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type");
    const queryId = searchParams.get("id") ?? pathId;

    if (type === "product") {
      const product = await db.product.findFirst({
        where: { id: queryId, userId: auth.user.id },
      });
      if (!product) {
        return jsonError(404, "Product not found.");
      }
      return serveStoredFile(
        product.productImage,
        product.productImage ?? "product-image"
      );
    }

    const invoice = await db.invoice.findFirst({
      where: { id: pathId, userId: auth.user.id },
    });
    if (!invoice) {
      return jsonError(404, "Document not found.");
    }
    return serveStoredFile(invoice.filePath, invoice.fileName);
  } catch (error) {
    return handleRouteError("GET /api/documents/[id]", error);
  }
}
