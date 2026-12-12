// POST /api/verification/upload — multipart invoice upload + extraction pipeline.

import { NextRequest, NextResponse } from "next/server";
import { jsonError, handleRouteError } from "@/lib/server/errors";
import { requireSessionOr401 } from "@/lib/server/auth";
import { MAX_INVOICE_BYTES, processUpload } from "@/lib/server/upload-pipeline";
import type { UploadResult } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return jsonError(400, "The upload request could not be read. Please attach a file.");
    }
    const file = form.get("file");
    if (!file || typeof file === "string") {
      return jsonError(400, "No file was uploaded. Please attach an invoice file.");
    }
    if (file.size === 0) {
      return jsonError(400, "The uploaded file is empty.");
    }
    if (file.size > MAX_INVOICE_BYTES) {
      return jsonError(400, "The file is too large. Invoices must be 10MB or smaller.");
    }
    const aiAssistValue = form.get("aiAssist");
    const aiAssist = typeof aiAssistValue === "string" && aiAssistValue === "true";
    // Optional user selections from the category-first wizard: the platform
    // (retailer id) the user believes the invoice belongs to, and the product
    // category they picked. The engine treats these as hints to cross-check —
    // never as proof.
    const platform = typeof form.get("platform") === "string" ? String(form.get("platform")).trim() : "";
    const category = typeof form.get("category") === "string" ? String(form.get("category")).trim() : "";

    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await processUpload({
      buffer,
      fileName: file.name,
      mimeType: file.type,
      aiAssist,
      userId: auth.user.id,
      platformHint: platform || null,
      categoryHint: category || null,
    });
    const body: UploadResult = result.uploadResult;
    return NextResponse.json(body);
  } catch (error) {
    return handleRouteError("POST /api/verification/upload", error);
  }
}
