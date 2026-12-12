// ClaimCheck AI — verification orchestration service.
// Ties together invoice correction, product upsert, warranty computation,
// the deterministic verification engine, persistence and notifications.

import { db } from "@/lib/db";
import type { Invoice, Product } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { logAudit } from "@/lib/server/audit";
import { createNotification } from "@/lib/server/notifications";
import { parseAmount, parseDateInput } from "@/lib/server/extraction";
import { HttpError } from "@/lib/server/errors";
import { RETAILER_REGISTRY } from "@/lib/server/retailers";
import { toIso } from "@/lib/server/serialize";
import { DEFAULT_SETTINGS as DEFAULT_SETTINGS_FALLBACK, getAppSettings } from "@/lib/server/settings";
import {
  aggregateChecks,
  buildSummary,
  recommendedActionFor,
  runChecks,
  type EngineInvoice,
  type EngineProduct,
} from "@/lib/server/verification-engine";
import { computeWarranty } from "@/lib/server/warranty";
import { verificationReportFromRecord } from "@/lib/server/serialize";
import type {
  AnalyzePayload,
  InvoiceFields,
  ProductFields,
  VerificationReport,
  VerificationStatus,
} from "@/lib/types";
import { PRODUCT_CATEGORIES } from "@/lib/types";

const VALID_CATEGORIES = new Set<string>(
  PRODUCT_CATEGORIES.map((entry) => entry.value)
);

const RETAILER_NAMES: Record<string, string> = Object.fromEntries(
  RETAILER_REGISTRY.map((r) => [r.id, r.name])
);

export interface VerificationOptions {
  isDemo?: boolean;
  createdAt?: Date;
  suppressNotification?: boolean;
  /** Owning account — used for per-user settings lookups. */
  userId?: string;
}

export interface VerificationOutcome {
  report: VerificationReport;
  recordId: string;
  overallStatus: VerificationStatus;
}

function toTextOrNull(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function toNumberOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) return parseAmount(value);
  return null;
}

function toDateOrNull(value: unknown): Date | null {
  return parseDateInput(value);
}

interface CoercedInvoice {
  invoiceNumber: string | null;
  purchaseDate: Date | null;
  sellerName: string | null;
  customerName: string | null;
  productName: string | null;
  brand: string | null;
  modelNumber: string | null;
  serialNumber: string | null;
  price: number | null;
  taxAmount: number | null;
  total: number | null;
  orderId: string | null;
  gstin: string | null;
  registrationNumber: string | null;
  engineNumber: string | null;
  purity: string | null;
  weightGrams: number | null;
  // Extended invoice intelligence
  quantity: number | null;
  discountAmount: number | null;
  deliveryCharge: number | null;
  paymentMode: string | null;
  sellerPhone: string | null;
  hsnSac: string | null;
  ean: string | null;
  fssai: string | null;
  batchNumber: string | null;
  expiryDate: string | null;
  warrantyOnInvoice: string | null;
}

function coerceInvoiceFields(raw: unknown): CoercedInvoice {
  const source = (raw ?? {}) as Record<string, unknown>;
  return {
    invoiceNumber: toTextOrNull(source.invoiceNumber),
    purchaseDate: toDateOrNull(source.purchaseDate),
    sellerName: toTextOrNull(source.sellerName),
    customerName: toTextOrNull(source.customerName),
    productName: toTextOrNull(source.productName),
    brand: toTextOrNull(source.brand),
    modelNumber: toTextOrNull(source.modelNumber),
    serialNumber: toTextOrNull(source.serialNumber),
    price: toNumberOrNull(source.price),
    taxAmount: toNumberOrNull(source.taxAmount),
    total: toNumberOrNull(source.total),
    orderId: toTextOrNull(source.orderId),
    gstin: toTextOrNull(source.gstin)?.toUpperCase() ?? null,
    registrationNumber: toTextOrNull(source.registrationNumber)?.toUpperCase() ?? null,
    engineNumber: toTextOrNull(source.engineNumber)?.toUpperCase() ?? null,
    purity: toTextOrNull(source.purity)?.toUpperCase() ?? null,
    weightGrams: toNumberOrNull(source.weightGrams),
    quantity: toNumberOrNull(source.quantity),
    discountAmount: toNumberOrNull(source.discountAmount),
    deliveryCharge: toNumberOrNull(source.deliveryCharge),
    paymentMode: toTextOrNull(source.paymentMode),
    sellerPhone: toTextOrNull(source.sellerPhone),
    hsnSac: toTextOrNull(source.hsnSac),
    ean: toTextOrNull(source.ean),
    fssai: toTextOrNull(source.fssai),
    batchNumber: toTextOrNull(source.batchNumber),
    expiryDate: toTextOrNull(source.expiryDate),
    warrantyOnInvoice: toTextOrNull(source.warrantyOnInvoice),
  };
}

function invoiceSnapshotOf(
  invoice: CoercedInvoice,
  retailer: { id: string; name: string } | null
): InvoiceFields {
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
    retailer: retailer?.id ?? null,
    retailerName: retailer?.name ?? null,
    registrationNumber: invoice.registrationNumber,
    engineNumber: invoice.engineNumber,
    purity: invoice.purity,
    weightGrams: invoice.weightGrams,
    quantity: invoice.quantity,
    discountAmount: invoice.discountAmount,
    deliveryCharge: invoice.deliveryCharge,
    paymentMode: invoice.paymentMode,
    sellerPhone: invoice.sellerPhone,
    hsnSac: invoice.hsnSac,
    ean: invoice.ean,
    fssai: invoice.fssai,
    batchNumber: invoice.batchNumber,
    expiryDate: invoice.expiryDate,
    warrantyOnInvoice: invoice.warrantyOnInvoice,
  };
}

export async function runVerification(
  payload: AnalyzePayload,
  options: VerificationOptions = {}
): Promise<VerificationOutcome> {
  if (
    !payload ||
    typeof payload !== "object" ||
    typeof payload.invoice !== "object" ||
    typeof payload.product !== "object" ||
    payload.invoice === null ||
    payload.product === null
  ) {
    throw new HttpError(400, "Invoice and product details are required.");
  }

  const isDemo = options.isDemo ?? false;
  const userId = options.userId ?? null;
  const invoiceInput = coerceInvoiceFields(payload.invoice);
  const productRaw = (payload.product ?? {}) as Record<string, unknown>;

  // ---- Invoice row (uploaded document) -----------------------------------
  let invoiceRow: Invoice | null = null;
  if (typeof payload.uploadId === "string" && payload.uploadId) {
    invoiceRow = await db.invoice.findFirst({
      where: { id: payload.uploadId, ...(userId ? { userId } : {}) },
    });
    if (!invoiceRow) {
      throw new HttpError(404, "The uploaded document was not found. Please upload it again.");
    }
  }

  // ---- Product row -------------------------------------------------------
  const requestedId =
    typeof productRaw.id === "string" && productRaw.id ? productRaw.id : null;
  const category =
    typeof productRaw.category === "string" && VALID_CATEGORIES.has(productRaw.category)
      ? productRaw.category
      : "other";
  const productInput: EngineProduct = {
    name: toTextOrNull(productRaw.name),
    brand: toTextOrNull(productRaw.brand),
    category,
    modelNumber: toTextOrNull(productRaw.modelNumber),
    serialNumber: toTextOrNull(productRaw.serialNumber),
    purchaseDate: toDateOrNull(productRaw.purchaseDate),
    warrantyMonths: null,
    registrationNumber: toTextOrNull(productRaw.registrationNumber)?.toUpperCase() ?? null,
    engineNumber: toTextOrNull(productRaw.engineNumber)?.toUpperCase() ?? null,
    purity: toTextOrNull(productRaw.purity)?.toUpperCase() ?? null,
    weightGrams: toNumberOrNull(productRaw.weightGrams),
  };
  const requestedMonths = productRaw.warrantyMonths;
  const effectiveMonths =
    typeof requestedMonths === "number" && Number.isFinite(requestedMonths)
      ? Math.round(requestedMonths)
      : 12;
  const warrantyType =
    productRaw.warrantyType === "extended" ? "extended" : "standard";

  let productRow: Product | null = null;
  if (requestedId) {
    productRow = await db.product.findFirst({
      where: { id: requestedId, ...(userId ? { userId } : {}) },
    });
    if (!productRow) {
      throw new HttpError(404, "The selected product was not found.");
    }
  } else if (productInput.name && productInput.brand) {
    productRow = await db.product.create({
      data: {
        userId,
        name: productInput.name,
        brand: productInput.brand,
        category,
        modelNumber: productInput.modelNumber,
        serialNumber: productInput.serialNumber,
        description: toTextOrNull(productRaw.description),
        warrantyMonths: effectiveMonths,
        warrantyType,
        purchaseDate: productInput.purchaseDate,
        registrationNumber: productInput.registrationNumber,
        engineNumber: productInput.engineNumber,
        purity: productInput.purity,
        weightGrams: productInput.weightGrams,
        isDemo,
      },
    });
  } else if (productInput.name && !productInput.brand) {
    throw new HttpError(400, "Product brand is required when a product name is provided.");
  }

  if (productRow && requestedId) {
    const updates: Record<string, unknown> = {};
    if (productInput.name !== null) updates.name = productInput.name;
    if (productInput.brand !== null) updates.brand = productInput.brand;
    if (productInput.modelNumber !== null) updates.modelNumber = productInput.modelNumber;
    if (productInput.serialNumber !== null) updates.serialNumber = productInput.serialNumber;
    if (productInput.purchaseDate !== null) updates.purchaseDate = productInput.purchaseDate;
    if (productInput.registrationNumber !== null) updates.registrationNumber = productInput.registrationNumber;
    if (productInput.engineNumber !== null) updates.engineNumber = productInput.engineNumber;
    if (productInput.purity !== null) updates.purity = productInput.purity;
    if (productInput.weightGrams !== null) updates.weightGrams = productInput.weightGrams;
    if (requestedMonths !== undefined && Number.isFinite(effectiveMonths)) {
      updates.warrantyMonths = effectiveMonths;
    }
    if (productRaw.category !== undefined) updates.category = category;
    if (productRaw.warrantyType !== undefined) updates.warrantyType = warrantyType;
    if (productRaw.description !== undefined) {
      updates.description = toTextOrNull(productRaw.description);
    }
    if (Object.keys(updates).length > 0) {
      productRow = await db.product.update({ where: { id: requestedId }, data: updates });
    }
  }

  const productPurchaseDate =
    productRow?.purchaseDate ?? productInput.purchaseDate ?? null;
  const engineProduct: EngineProduct = {
    name: productRow?.name ?? productInput.name,
    brand: productRow?.brand ?? productInput.brand,
    category: productRow?.category ?? category,
    modelNumber: productRow?.modelNumber ?? productInput.modelNumber,
    serialNumber: productRow?.serialNumber ?? productInput.serialNumber,
    purchaseDate: productPurchaseDate,
    warrantyMonths: productRow?.warrantyMonths ?? effectiveMonths,
    registrationNumber: productRow?.registrationNumber ?? productInput.registrationNumber,
    engineNumber: productRow?.engineNumber ?? productInput.engineNumber,
    purity: productRow?.purity ?? productInput.purity,
    weightGrams: productRow?.weightGrams ?? productInput.weightGrams,
  };

  // ---- Persist corrected invoice fields ---------------------------------
  const detectedRetailer =
    invoiceRow?.retailer
      ? {
          id: invoiceRow.retailer,
          name: RETAILER_NAMES[invoiceRow.retailer] ?? invoiceRow.retailer,
          confidence: invoiceRow.retailerConfidence,
        }
      : null;
  if (invoiceRow) {
    invoiceRow = await db.invoice.update({
      where: { id: invoiceRow.id },
      data: {
        invoiceNumber: invoiceInput.invoiceNumber,
        purchaseDate: invoiceInput.purchaseDate,
        sellerName: invoiceInput.sellerName,
        customerName: invoiceInput.customerName,
        productName: invoiceInput.productName,
        brand: invoiceInput.brand,
        modelNumber: invoiceInput.modelNumber,
        serialNumber: invoiceInput.serialNumber,
        price: invoiceInput.price,
        taxAmount: invoiceInput.taxAmount,
        total: invoiceInput.total,
        orderId: invoiceInput.orderId,
        gstin: invoiceInput.gstin,
        registrationNumber: invoiceInput.registrationNumber,
        engineNumber: invoiceInput.engineNumber,
        purity: invoiceInput.purity,
        weightGrams: invoiceInput.weightGrams,
        productId: productRow?.id ?? null,
      },
    });
  }

  const engineInvoice: EngineInvoice = invoiceRow
    ? {
        invoiceNumber: invoiceRow.invoiceNumber,
        purchaseDate: invoiceRow.purchaseDate,
        productName: invoiceRow.productName,
        brand: invoiceRow.brand,
        modelNumber: invoiceRow.modelNumber,
        serialNumber: invoiceRow.serialNumber,
        price: invoiceRow.price,
        taxAmount: invoiceRow.taxAmount,
        total: invoiceRow.total,
        orderId: invoiceRow.orderId,
        gstin: invoiceRow.gstin,
        retailer: detectedRetailer,
        registrationNumber: invoiceRow.registrationNumber,
        engineNumber: invoiceRow.engineNumber,
        purity: invoiceRow.purity,
        weightGrams: invoiceRow.weightGrams,
        // Extended intelligence lives on the user-confirmed payload (the DB
        // invoice row keeps only the core columns).
        quantity: invoiceInput.quantity,
        discountAmount: invoiceInput.discountAmount,
        deliveryCharge: invoiceInput.deliveryCharge,
      }
    : {
        invoiceNumber: invoiceInput.invoiceNumber,
        purchaseDate: invoiceInput.purchaseDate,
        productName: invoiceInput.productName,
        brand: invoiceInput.brand,
        modelNumber: invoiceInput.modelNumber,
        serialNumber: invoiceInput.serialNumber,
        price: invoiceInput.price,
        taxAmount: invoiceInput.taxAmount,
        total: invoiceInput.total,
        orderId: invoiceInput.orderId,
        gstin: invoiceInput.gstin,
        retailer: null,
        registrationNumber: invoiceInput.registrationNumber,
        engineNumber: invoiceInput.engineNumber,
        purity: invoiceInput.purity,
        weightGrams: invoiceInput.weightGrams,
        quantity: invoiceInput.quantity,
        discountAmount: invoiceInput.discountAmount,
        deliveryCharge: invoiceInput.deliveryCharge,
      };

  // ---- Warranty computation ----------------------------------------------
  const startDate =
    productPurchaseDate ?? invoiceInput.purchaseDate ?? invoiceRow?.purchaseDate ?? null;
  const analysis = startDate
    ? computeWarranty({
        purchaseDate: startDate,
        warrantyMonths: engineProduct.warrantyMonths ?? 12,
        warrantyType: productRow?.warrantyType ?? warrantyType,
      })
    : null;

  if (productRow && analysis) {
    const denormalizedStatus =
      analysis.status === "not_started" ? "upcoming" : analysis.status;
    const existing = await db.warrantyRecord.findFirst({
      where: { productId: productRow.id },
    });
    const warrantyData = {
      startDate: analysis.startDate,
      endDate: analysis.endDate,
      durationMonths: analysis.durationMonths,
      warrantyType: analysis.warrantyType,
      status: denormalizedStatus,
      isDemo,
      userId,
    };
    if (existing) {
      await db.warrantyRecord.update({ where: { id: existing.id }, data: warrantyData });
    } else {
      await db.warrantyRecord.create({
        data: { ...warrantyData, productId: productRow.id },
      });
    }
  }

  // ---- Verification engine ----------------------------------------------
  const checks = await runChecks({
    invoice: engineInvoice,
    product: engineProduct,
    ocrConfidence: invoiceRow?.ocrConfidence ?? null,
    invoiceId: invoiceRow?.id ?? null,
  });
  const { overallStatus, counts } = aggregateChecks(checks);

  const warrantyView = analysis
    ? {
        status: analysis.status,
        eligibility: analysis.eligibility,
        daysRemaining: analysis.daysRemaining,
      }
    : {
        status: "unknown" as const,
        eligibility: "pending" as const,
        daysRemaining: null,
      };
  const summary = buildSummary(overallStatus, counts, warrantyView);
  const recommendedAction = recommendedActionFor(overallStatus);

  const productSnapshot: ProductFields = {
    name: engineProduct.name,
    brand: engineProduct.brand,
    category: productRow?.category ?? category,
    modelNumber: engineProduct.modelNumber,
    serialNumber: engineProduct.serialNumber,
    purchaseDate: toIso(productPurchaseDate),
    warrantyMonths: engineProduct.warrantyMonths,
    warrantyType: productRow?.warrantyType ?? warrantyType,
    description: toTextOrNull(productRaw.description),
    registrationNumber: engineProduct.registrationNumber,
    engineNumber: engineProduct.engineNumber,
    purity: engineProduct.purity,
    weightGrams: engineProduct.weightGrams,
  };

  const record = await db.verificationRecord.create({
    data: {
      userId,
      overallStatus,
      warrantyEligibility: warrantyView.eligibility,
      warrantyStatus: warrantyView.status,
      warrantyExpiry: analysis ? analysis.endDate : null,
      daysRemaining: analysis ? analysis.daysRemaining : null,
      ocrConfidence: invoiceRow?.ocrConfidence ?? null,
      matchedCount: counts.matched,
      mismatchedCount: counts.mismatched,
      missingCount: counts.missing,
      warningCount: counts.warnings,
      checks: checks as unknown as Prisma.InputJsonValue,
      recommendedAction,
      invoiceSnapshot: invoiceSnapshotOf(
        invoiceRow
          ? {
              invoiceNumber: invoiceRow.invoiceNumber,
              purchaseDate: invoiceRow.purchaseDate,
              sellerName: invoiceRow.sellerName,
              customerName: invoiceRow.customerName,
              productName: invoiceRow.productName,
              brand: invoiceRow.brand,
              modelNumber: invoiceRow.modelNumber,
              serialNumber: invoiceRow.serialNumber,
              price: invoiceRow.price,
              taxAmount: invoiceRow.taxAmount,
              total: invoiceRow.total,
              orderId: invoiceRow.orderId,
              gstin: invoiceRow.gstin,
              registrationNumber: invoiceRow.registrationNumber,
              engineNumber: invoiceRow.engineNumber,
              purity: invoiceRow.purity,
              weightGrams: invoiceRow.weightGrams,
              // Extended intelligence comes from the user-confirmed payload.
              quantity: invoiceInput.quantity,
              discountAmount: invoiceInput.discountAmount,
              deliveryCharge: invoiceInput.deliveryCharge,
              paymentMode: invoiceInput.paymentMode,
              sellerPhone: invoiceInput.sellerPhone,
              hsnSac: invoiceInput.hsnSac,
              ean: invoiceInput.ean,
              fssai: invoiceInput.fssai,
              batchNumber: invoiceInput.batchNumber,
              expiryDate: invoiceInput.expiryDate,
              warrantyOnInvoice: invoiceInput.warrantyOnInvoice,
            }
          : invoiceInput,
        detectedRetailer
      ) as unknown as Prisma.InputJsonValue,
      productSnapshot: productSnapshot as unknown as Prisma.InputJsonValue,
      invoiceId: invoiceRow?.id ?? null,
      productId: productRow?.id ?? null,
      isDemo,
      ...(options.createdAt ? { createdAt: options.createdAt } : {}),
    },
  });

  await logAudit("verification.create", "VerificationRecord", record.id, {
    overallStatus,
    matched: counts.matched,
    mismatched: counts.mismatched,
    missing: counts.missing,
  }, userId);

  if (!options.suppressNotification) {
    const settings = options.userId
      ? await getAppSettings(options.userId)
      : DEFAULT_SETTINGS_FALLBACK;
    if (settings.notifications.verificationResults) {
      const type =
        overallStatus === "verified"
          ? "success"
          : overallStatus === "flagged"
            ? "warning"
            : "info";
      const label =
        overallStatus === "verified"
          ? "verified successfully"
          : overallStatus === "flagged"
            ? "flagged for review"
            : "requires manual review";
      const productName = engineProduct.name ?? engineInvoice.productName ?? "Product";
      await createNotification({
        title: `Verification ${label}`,
        message: `${productName}: ${counts.matched} checks passed, ${counts.mismatched} mismatches, ${counts.missing} missing. ${recommendedAction}`,
        type,
        category: "verification",
        userId,
      });
    }
  }

  const report = verificationReportFromRecord(record, summary);
  return { report, recordId: record.id, overallStatus };
}
