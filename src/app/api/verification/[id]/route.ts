// GET /api/verification/[id] — fetch a full verification report.
// DELETE /api/verification/[id] — delete a verification (and its orphaned
// invoice + stored file, per the privacy requirement).

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logAudit } from "@/lib/server/audit";
import { requireSessionOr401 } from "@/lib/server/auth";
import { jsonError, handleRouteError } from "@/lib/server/errors";
import { deleteStoredFile } from "@/lib/server/storage";
import { verificationReportFromRecord } from "@/lib/server/serialize";
import { buildSummary } from "@/lib/server/verification-engine";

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
    const record = await db.verificationRecord.findFirst({
      where: { id, userId: auth.user.id },
    });
    if (!record) {
      return jsonError(404, "Verification record not found.");
    }
    const summary = buildSummary(
      record.overallStatus as Parameters<typeof buildSummary>[0],
      {
        matched: record.matchedCount,
        mismatched: record.mismatchedCount,
        missing: record.missingCount,
        warnings: record.warningCount,
      },
      {
        status: record.warrantyStatus,
        eligibility: record.warrantyEligibility as Parameters<typeof buildSummary>[2]["eligibility"],
        daysRemaining: record.daysRemaining,
      }
    );
    return NextResponse.json(verificationReportFromRecord(record, summary));
  } catch (error) {
    return handleRouteError("GET /api/verification/[id]", error);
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
    const record = await db.verificationRecord.findFirst({
      where: { id, userId: auth.user.id },
    });
    if (!record) {
      return jsonError(404, "Verification record not found.");
    }
    await db.verificationRecord.delete({ where: { id } });

    if (record.invoiceId) {
      const remaining = await db.verificationRecord.count({
        where: { invoiceId: record.invoiceId },
      });
      if (remaining === 0) {
        const invoice = await db.invoice.findUnique({
          where: { id: record.invoiceId },
        });
        if (invoice) {
          await db.invoice.delete({ where: { id: invoice.id } });
          await deleteStoredFile(invoice.filePath);
        }
      }
    }

    await logAudit("document.delete", "VerificationRecord", id, {
      overallStatus: record.overallStatus,
    }, auth.user.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleRouteError("DELETE /api/verification/[id]", error);
  }
}
