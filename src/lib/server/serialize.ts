// ClaimCheck AI — serialization helpers (DB rows -> API DTOs).
// Dates must be ISO strings; internal file paths must never leak.

import { RETAILER_REGISTRY } from "@/lib/server/retailers";
import type {
  Invoice,
  Notification,
  Product,
  VerificationRecord,
  WarrantyRecord,
} from "@prisma/client";
import type {
  CheckResult,
  Eligibility,
  HistoryRow,
  InvoiceFields,
  NotificationDTO,
  ProductDTO,
  ProductFields,
  VerificationReport,
  WarrantyStatus,
} from "@/lib/types";

const RETAILER_NAMES: Record<string, string> = Object.fromEntries(
  RETAILER_REGISTRY.map((r) => [r.id, r.name])
);

export function toIso(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function serializeProduct(product: Product): ProductDTO {
  return {
    id: product.id,
    name: product.name,
    brand: product.brand,
    category: product.category,
    modelNumber: product.modelNumber,
    serialNumber: product.serialNumber,
    description: product.description,
    warrantyMonths: product.warrantyMonths,
    warrantyType: product.warrantyType,
    purchaseDate: toIso(product.purchaseDate),
    productImage: product.productImage,
    registrationNumber: product.registrationNumber,
    engineNumber: product.engineNumber,
    purity: product.purity,
    weightGrams: product.weightGrams,
    isDemo: product.isDemo,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  };
}

export function serializeInvoiceFields(invoice: Invoice): InvoiceFields {
  return {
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
    orderId: invoice.orderId,
    gstin: invoice.gstin,
    retailer: invoice.retailer,
    retailerName: invoice.retailer ? RETAILER_NAMES[invoice.retailer] ?? invoice.retailer : null,
    registrationNumber: invoice.registrationNumber,
    engineNumber: invoice.engineNumber,
    purity: invoice.purity,
    weightGrams: invoice.weightGrams,
  };
}

export function serializeNotification(row: Notification): NotificationDTO {
  return {
    id: row.id,
    title: row.title,
    message: row.message,
    type: row.type as NotificationDTO["type"],
    category: row.category,
    read: row.read,
    createdAt: row.createdAt.toISOString(),
  };
}

export function readChecks(record: VerificationRecord): CheckResult[] {
  const checks = record.checks as unknown as CheckResult[] | null;
  return Array.isArray(checks) ? checks : [];
}

export function readInvoiceSnapshot(
  record: VerificationRecord
): InvoiceFields | null {
  const snapshot = record.invoiceSnapshot as unknown as InvoiceFields | null;
  return snapshot && typeof snapshot === "object" ? snapshot : null;
}

export function readProductSnapshot(
  record: VerificationRecord
): ProductFields | null {
  const snapshot = record.productSnapshot as unknown as ProductFields | null;
  return snapshot && typeof snapshot === "object" ? snapshot : null;
}

export function historyRow(record: VerificationRecord): HistoryRow {
  const invoice = readInvoiceSnapshot(record);
  const product = readProductSnapshot(record);
  return {
    id: record.id,
    createdAt: record.createdAt.toISOString(),
    overallStatus: record.overallStatus as HistoryRow["overallStatus"],
    warrantyStatus: record.warrantyStatus as WarrantyStatus,
    warrantyEligibility: record.warrantyEligibility as Eligibility,
    ocrConfidence: record.ocrConfidence,
    matchedCount: record.matchedCount,
    mismatchedCount: record.mismatchedCount,
    missingCount: record.missingCount,
    productName: product?.name ?? invoice?.productName ?? null,
    brand: product?.brand ?? invoice?.brand ?? null,
    category: product?.category ?? null,
    invoiceNumber: invoice?.invoiceNumber ?? null,
    retailer: invoice?.retailer ?? null,
    isDemo: record.isDemo,
  };
}

export function warrantyRecordToAnalysis(
  record: {
    startDate: Date;
    endDate: Date;
    durationMonths: number;
    warrantyType: string;
  },
  productPurchaseDate: Date | null
): {
  status: WarrantyStatus;
  eligibility: Eligibility;
  startDate: string | null;
  endDate: string | null;
  daysRemaining: number | null;
  durationMonths: number | null;
  warrantyType: string;
} {
  const now = Date.now();
  const start = record.startDate.getTime();
  const end = record.endDate.getTime();
  const DAY = 86_400_000;
  let status: WarrantyStatus = "unknown";
  if (start > now) status = "not_started";
  else if (end < now) status = "expired";
  else status = "active";
  const eligibility: Eligibility =
    status === "active"
      ? "eligible"
      : status === "expired"
        ? "not_eligible"
        : "pending";
  return {
    status,
    eligibility,
    startDate: toIso(productPurchaseDate ?? record.startDate),
    endDate: toIso(record.endDate),
    daysRemaining: Math.ceil((end - now) / DAY),
    durationMonths: record.durationMonths,
    warrantyType: record.warrantyType,
  };
}

export function verificationReportFromRecord(
  record: VerificationRecord,
  summary: string
): VerificationReport {
  const invoice = readInvoiceSnapshot(record);
  const product = readProductSnapshot(record);
  const endDate = toIso(record.warrantyExpiry);
  return {
    id: record.id,
    createdAt: record.createdAt.toISOString(),
    overallStatus: record.overallStatus as VerificationReport["overallStatus"],
    summary,
    warranty: {
      status: record.warrantyStatus as WarrantyStatus,
      eligibility: record.warrantyEligibility as Eligibility,
      startDate: product?.purchaseDate ?? invoice?.purchaseDate ?? null,
      endDate,
      daysRemaining: record.daysRemaining,
      durationMonths: product?.warrantyMonths ?? null,
      warrantyType: product?.warrantyType ?? "standard",
    },
    counts: {
      matched: record.matchedCount,
      mismatched: record.mismatchedCount,
      missing: record.missingCount,
      warnings: record.warningCount,
    },
    ocrConfidence: record.ocrConfidence,
    checks: readChecks(record),
    recommendedAction: record.recommendedAction ?? "",
    invoice,
    product,
    productId: record.productId ?? null,
    isDemo: record.isDemo,
  };
}

/** Recompute a warranty's live status (active | expired | upcoming). */
export function liveWarrantyStatus(
  start: Date,
  end: Date
): "active" | "expired" | "upcoming" {
  const now = Date.now();
  if (start.getTime() > now) return "upcoming";
  if (end.getTime() < now) return "expired";
  return "active";
}

export function daysBetween(from: Date, to: Date): number {
  return Math.ceil((to.getTime() - from.getTime()) / 86_400_000);
}

// Re-export WarrantyRecord type so route code can type relation includes.
export type { WarrantyRecord };
