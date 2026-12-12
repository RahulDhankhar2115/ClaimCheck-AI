// GET /api/export — full JSON data export (the signed-in user's own data only).

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSessionOr401, serializeUser } from "@/lib/server/auth";
import { handleRouteError } from "@/lib/server/errors";
import {
  serializeProduct,
  serializeNotification,
  toIso,
  verificationReportFromRecord,
} from "@/lib/server/serialize";
import { buildSummary } from "@/lib/server/verification-engine";

export const runtime = "nodejs";

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const [products, invoices, warranties, verifications, notifications] =
      await Promise.all([
        db.product.findMany({ where: { userId: auth.user.id }, orderBy: { createdAt: "desc" } }),
        db.invoice.findMany({ where: { userId: auth.user.id }, orderBy: { createdAt: "desc" } }),
        db.warrantyRecord.findMany({ where: { userId: auth.user.id }, include: { product: true }, orderBy: { endDate: "asc" } }),
        db.verificationRecord.findMany({ where: { userId: auth.user.id }, orderBy: { createdAt: "desc" } }),
        db.notification.findMany({ where: { userId: auth.user.id }, orderBy: { createdAt: "desc" } }),
      ]);

    const body = {
      account: serializeUser(auth.user),
      products: products.map(serializeProduct),
      invoices: invoices.map((invoice) => ({
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        purchaseDate: toIso(invoice.purchaseDate),
        sellerName: invoice.sellerName,
        customerName: invoice.customerName,
        productName: invoice.productName,
        brand: invoice.brand,
        modelNumber: invoice.modelNumber,
        serialNumber: invoice.serialNumber,
        price: invoice.price,
        taxAmount: invoice.taxAmount,
        total: invoice.total,
        ocrConfidence: invoice.ocrConfidence,
        extractionMode: invoice.extractionMode,
        fileName: invoice.fileName,
        fileType: invoice.fileType,
        fileSize: invoice.fileSize,
        productId: invoice.productId,
        isDemo: invoice.isDemo,
        createdAt: invoice.createdAt.toISOString(),
      })),
      warranties: warranties.map((warranty) => ({
        id: warranty.id,
        productId: warranty.productId,
        productName: warranty.product.name,
        brand: warranty.product.brand,
        startDate: warranty.startDate.toISOString(),
        endDate: warranty.endDate.toISOString(),
        durationMonths: warranty.durationMonths,
        warrantyType: warranty.warrantyType,
        status: warranty.status,
        isDemo: warranty.isDemo,
      })),
      verifications: verifications.map((record) =>
        verificationReportFromRecord(
          record,
          buildSummary(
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
          )
        )
      ),
      notifications: notifications.map(serializeNotification),
      exportedAt: new Date().toISOString(),
    };
    return NextResponse.json(body);
  } catch (error) {
    return handleRouteError("GET /api/export", error);
  }
}
