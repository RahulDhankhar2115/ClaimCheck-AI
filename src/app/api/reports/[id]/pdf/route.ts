// GET /api/reports/[id]/pdf — professional PDF verification report.

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSessionOr401 } from "@/lib/server/auth";
import { jsonError, handleRouteError } from "@/lib/server/errors";
import { buildVerificationReportPdf } from "@/lib/server/report-pdf";
import { verificationReportFromRecord } from "@/lib/server/serialize";
import { buildSummary } from "@/lib/server/verification-engine";

export const runtime = "nodejs";
export const maxDuration = 60;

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
    const report = verificationReportFromRecord(record, summary);
    const pdfBytes = await buildVerificationReportPdf(report);
    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="claimcheck-report-${id}.pdf"`,
      },
    });
  } catch (error) {
    return handleRouteError("GET /api/reports/[id]/pdf", error);
  }
}
