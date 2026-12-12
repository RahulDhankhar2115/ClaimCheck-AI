// POST /api/products/[id]/image — upload a product image (images only, <=5MB).

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logAudit } from "@/lib/server/audit";
import { requireSessionOr401 } from "@/lib/server/auth";
import { jsonError, handleRouteError } from "@/lib/server/errors";
import { serializeProduct } from "@/lib/server/serialize";
import {
  deleteStoredFile,
  magicBytesMatch,
  storeFile,
  type StoredExtension,
} from "@/lib/server/storage";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB

const IMAGE_MIME: Record<string, StoredExtension> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
};

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(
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

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return jsonError(400, "The upload request could not be read. Please attach an image.");
    }
    const file = form.get("file");
    if (!file || typeof file === "string") {
      return jsonError(400, "No file was uploaded. Please attach a product image.");
    }
    const extension = IMAGE_MIME[(file.type || "").toLowerCase()];
    if (!extension) {
      return jsonError(400, "Product images must be PNG or JPEG files.");
    }
    if (file.size > MAX_PRODUCT_IMAGE_BYTES) {
      return jsonError(400, "The image is too large. Product images must be 5MB or smaller.");
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.length === 0 || !magicBytesMatch(buffer, extension)) {
      return jsonError(400, "The file content does not match its type. Please upload a valid PNG or JPEG image.");
    }

    const stored = storeFile(buffer, extension);
    if (product.productImage) {
      await deleteStoredFile(product.productImage);
    }
    const updated = await db.product.update({
      where: { id },
      data: { productImage: stored.storedName },
    });
    await logAudit("product.image.upload", "Product", id, {
      fileType: extension,
      sizeBytes: buffer.length,
    }, auth.user.id);
    return NextResponse.json(serializeProduct(updated));
  } catch (error) {
    return handleRouteError("POST /api/products/[id]/image", error);
  }
}
