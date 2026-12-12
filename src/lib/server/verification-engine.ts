// ClaimCheck AI — deterministic, explainable verification engine.
// Compares invoice fields against registered product details and produces
// CheckResult[] with plain-English, evidence-based explanations.
// The engine never accuses fraud: inconsistencies are flagged for review.

import { db } from "@/lib/db";
import {
  findRetailer,
  nearestGstSlab,
  validateGstin,
  validateInvoiceNumberFormat,
  validateOrderIdFormat,
} from "@/lib/server/retailers";
import { categoryProfile, type CategoryProfile } from "@/lib/types";
import type {
  CheckResult,
  CheckResultValue,
  Eligibility,
  VerificationStatus,
} from "@/lib/types";

// ---------------------------------------------------------------------------
// Normalization + similarity helpers
// ---------------------------------------------------------------------------

function present(value: string | null | undefined): value is string {
  return value !== null && value !== undefined && String(value).trim() !== "";
}

/** Lowercase, strip punctuation and spaces. */
export function normalizeLoose(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Uppercase, remove spaces and dashes (model numbers). */
export function normalizeModel(value: string): string {
  return value.toUpperCase().replace(/[\s-]/g, "");
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    previous = current;
  }
  return previous[b.length];
}

export function similarity(a: string, b: string): number {
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  const distance = levenshtein(a, b);
  return 1 - distance / Math.max(a.length, b.length);
}

function formatIsoDate(date: Date): string {
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function sameCalendarDate(a: Date, b: Date): boolean {
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

// ---------------------------------------------------------------------------
// Engine inputs
// ---------------------------------------------------------------------------

export interface EngineRetailer {
  id: string;
  name: string;
  confidence: number | null;
}

export interface EngineInvoice {
  invoiceNumber: string | null;
  purchaseDate: Date | null;
  productName: string | null;
  brand: string | null;
  modelNumber: string | null;
  serialNumber: string | null;
  price: number | null;
  taxAmount: number | null;
  total: number | null;
  orderId: string | null;
  gstin: string | null;
  retailer: EngineRetailer | null;
  // Category-specific identifiers (vehicles / jewellery)
  registrationNumber: string | null;
  engineNumber: string | null;
  purity: string | null;
  weightGrams: number | null;
  // Extended invoice intelligence (quantity / discount / delivery charge)
  quantity?: number | null;
  discountAmount?: number | null;
  deliveryCharge?: number | null;
}

export interface EngineProduct {
  name: string | null;
  brand: string | null;
  category: string | null;
  modelNumber: string | null;
  serialNumber: string | null;
  purchaseDate: Date | null;
  warrantyMonths: number | null;
  // Category-specific identifiers (vehicles / jewellery)
  registrationNumber: string | null;
  engineNumber: string | null;
  purity: string | null;
  weightGrams: number | null;
}

export interface VerificationInput {
  invoice: EngineInvoice;
  product: EngineProduct;
  ocrConfidence: number | null;
  /** Current invoice row id, used to exclude it from duplicate detection. */
  invoiceId: string | null;
}

function missingSideCheck(
  id: string,
  name: string,
  category: CheckResult["category"],
  label: string,
  invoiceValue: string | null,
  productValue: string | null
): CheckResult {
  const invoiceHas = present(invoiceValue);
  const productHas = present(productValue);
  if (invoiceHas && productHas) {
    // Both present — the caller performs the actual comparison.
    return {
      id,
      name,
      category,
      result: "pass",
      severity: "low",
      explanation: `${label} is available on both the invoice and the product.`,
    };
  }
  if (invoiceHas || productHas) {
    const presentOn = invoiceHas ? "invoice" : "registered product";
    const missingOn = invoiceHas ? "registered product" : "invoice";
    return {
      id,
      name,
      category,
      result: "missing",
      severity: "medium",
      explanation: `${label} is present on the ${presentOn} but missing on the ${missingOn} — provide it for a stronger verification. Missing information is not an indicator of fraud.`,
      expected: productValue ?? undefined,
      extracted: invoiceValue ?? undefined,
    };
  }
  return {
    id,
    name,
    category,
    result: "missing",
    severity: "low",
    explanation: `${label} is missing on both the invoice and the registered product.`,
  };
}

// ---------------------------------------------------------------------------
// Individual checks
// ---------------------------------------------------------------------------

function checkProductName(input: VerificationInput): CheckResult {
  const invoiceName = input.invoice.productName;
  const productName = input.product.name;
  if (!present(invoiceName) || !present(productName)) {
    return missingSideCheck(
      "product-name",
      "Product name",
      "consistency",
      "Product name",
      invoiceName,
      productName
    );
  }
  const score = similarity(normalizeLoose(invoiceName), normalizeLoose(productName));
  const expected = productName;
  const extracted = invoiceName;
  if (score >= 0.85) {
    return {
      id: "product-name",
      name: "Product name",
      category: "consistency",
      result: "pass",
      severity: "low",
      confidence: Math.round(score * 1000) / 1000,
      explanation: `The invoice product name and the registered product name match (${Math.round(score * 100)}% similarity).`,
      expected,
      extracted,
    };
  }
  if (score >= 0.6) {
    return {
      id: "product-name",
      name: "Product name",
      category: "consistency",
      result: "warning",
      severity: "medium",
      confidence: Math.round(score * 1000) / 1000,
      explanation: `The product names are only partially similar (${Math.round(score * 100)}% similarity) — review whether they refer to the same product.`,
      expected,
      extracted,
    };
  }
  return {
    id: "product-name",
    name: "Product name",
    category: "consistency",
    result: "mismatch",
    severity: "high",
    confidence: Math.round(score * 1000) / 1000,
    explanation: `The invoice product name and the registered product name differ significantly (${Math.round(score * 100)}% similarity) — review the product details.`,
    expected,
    extracted,
  };
}

function checkBrand(input: VerificationInput): CheckResult {
  const invoiceBrand = input.invoice.brand;
  const productBrand = input.product.brand;
  if (!present(invoiceBrand) || !present(productBrand)) {
    return missingSideCheck(
      "brand",
      "Brand",
      "consistency",
      "Brand",
      invoiceBrand,
      productBrand
    );
  }
  const a = normalizeLoose(invoiceBrand);
  const b = normalizeLoose(productBrand);
  const score = a === b ? 1 : similarity(a, b);
  if (a === b || score >= 0.9) {
    return {
      id: "brand",
      name: "Brand",
      category: "consistency",
      result: "pass",
      severity: "low",
      confidence: Math.round(score * 1000) / 1000,
      explanation: `The invoice brand "${invoiceBrand}" matches the registered brand "${productBrand}".`,
      expected: productBrand,
      extracted: invoiceBrand,
    };
  }
  return {
    id: "brand",
    name: "Brand",
    category: "consistency",
    result: "mismatch",
    severity: "high",
    confidence: Math.round(score * 1000) / 1000,
    explanation: `The invoice brand "${invoiceBrand}" does not match the registered brand "${productBrand}" — review the product details.`,
    expected: productBrand,
    extracted: invoiceBrand,
  };
}

function checkModelNumber(input: VerificationInput, profile: CategoryProfile): CheckResult {
  const invoiceModel = input.invoice.modelNumber;
  const productModel = input.product.modelNumber;
  const label = profile.modelLabel;
  if (!present(invoiceModel) || !present(productModel)) {
    return missingSideCheck(
      "model-number",
      label,
      "consistency",
      label,
      invoiceModel,
      productModel
    );
  }
  const a = normalizeModel(invoiceModel);
  const b = normalizeModel(productModel);
  if (a === b) {
    return {
      id: "model-number",
      name: label,
      category: "consistency",
      result: "pass",
      severity: "low",
      explanation: `The document ${label.toLowerCase()} "${invoiceModel}" exactly matches the registered "${productModel}".`,
      expected: productModel,
      extracted: invoiceModel,
    };
  }
  return {
    id: "model-number",
    name: label,
    category: "consistency",
    result: "mismatch",
    severity: "high",
    explanation: `The document ${label.toLowerCase()} "${invoiceModel}" does not match the registered "${productModel}" — review the item registration.`,
    expected: productModel,
    extracted: invoiceModel,
  };
}

function checkSerialNumber(input: VerificationInput, profile: CategoryProfile): CheckResult {
  const invoiceSerial = input.invoice.serialNumber;
  const productSerial = input.product.serialNumber;
  const label = profile.identifierLabel;
  if (present(invoiceSerial) && present(productSerial)) {
    if (normalizeIdentifier(invoiceSerial) === normalizeIdentifier(productSerial)) {
      return {
        id: "serial-number",
        name: label,
        category: "consistency",
        result: "pass",
        severity: "low",
        explanation: `The ${label.toLowerCase()} on the document matches the registered item.`,
        expected: productSerial,
        extracted: invoiceSerial,
      };
    }
    return {
      id: "serial-number",
      name: label,
      category: "consistency",
      result: "mismatch",
      severity: "high",
      explanation: `The document ${label.toLowerCase()} "${invoiceSerial}" does not match the registered "${productSerial}" — review the item registration.`,
      expected: productSerial,
      extracted: invoiceSerial,
    };
  }
  if (present(invoiceSerial) !== present(productSerial)) {
    const hasInvoice = present(invoiceSerial);
    return {
      id: "serial-number",
      name: label,
      category: "consistency",
      result: "missing",
      severity: "medium",
      explanation: `${label} is present on the ${hasInvoice ? "document" : "registered item"} but missing on the ${hasInvoice ? "registered item" : "document"}. This is NOT fraud — simply missing information.`,
      expected: productSerial ?? undefined,
      extracted: invoiceSerial ?? undefined,
    };
  }
  return {
    id: "serial-number",
    name: label,
    category: "consistency",
    result: "missing",
    severity: "low",
    explanation: `${label} is missing on both the document and the registered item.`,
  };
}

function checkPurchaseDate(input: VerificationInput): CheckResult {
  const invoiceDate = input.invoice.purchaseDate;
  const productDate = input.product.purchaseDate;
  if (invoiceDate && productDate) {
    if (sameCalendarDate(invoiceDate, productDate)) {
      return {
        id: "purchase-date",
        name: "Purchase date",
        category: "consistency",
        result: "pass",
        severity: "low",
        explanation: `The invoice purchase date and the registered purchase date are the same (${formatIsoDate(invoiceDate)}).`,
        expected: productDate.toISOString().slice(0, 10),
        extracted: invoiceDate.toISOString().slice(0, 10),
      };
    }
    return {
      id: "purchase-date",
      name: "Purchase date",
      category: "consistency",
      result: "mismatch",
      severity: "high",
      explanation: `The invoice purchase date (${formatIsoDate(invoiceDate)}) differs from the registered purchase date (${formatIsoDate(productDate)}) — review which date is correct.`,
      expected: productDate.toISOString().slice(0, 10),
      extracted: invoiceDate.toISOString().slice(0, 10),
    };
  }
  const severity: CheckResult["severity"] = invoiceDate || productDate ? "medium" : "low";
  const explanation = invoiceDate
    ? "The purchase date is on the invoice but not registered on the product — add it to the product for a stronger verification."
    : productDate
      ? "The purchase date is registered on the product but not on the invoice — provide it for a stronger verification."
      : "Purchase date is not available on the invoice or the product registration.";
  return {
    id: "purchase-date",
    name: "Purchase date",
    category: "consistency",
    result: "missing",
    severity,
    explanation,
  };
}

function checkInvoiceNumber(input: VerificationInput): CheckResult {
  const invoiceNumber = input.invoice.invoiceNumber;
  const retailerId = input.invoice.retailer?.id ?? null;
  if (present(invoiceNumber)) {
    const format = validateInvoiceNumberFormat(invoiceNumber, retailerId);
    if (format && !format.matches) {
      return {
        id: "invoice-number",
        name: "Invoice number",
        category: "integrity",
        result: "warning",
        severity: "medium",
        explanation: `Invoice number "${invoiceNumber}" is present but does not follow the typical ${input.invoice.retailer?.name} format (${format.formatNote}) — please double-check it.`,
        extracted: invoiceNumber,
      };
    }
    const extra = format?.matches
      ? ` It follows the ${input.invoice.retailer?.name} invoice number format (${format.formatNote}).`
      : "";
    return {
      id: "invoice-number",
      name: "Invoice number",
      category: "integrity",
      result: "pass",
      severity: "low",
      explanation: `Invoice number "${invoiceNumber}" is present on the document.${extra}`,
      extracted: invoiceNumber,
    };
  }
  return {
    id: "invoice-number",
    name: "Invoice number",
    category: "integrity",
    result: "warning",
    severity: "medium",
    explanation: "Invoice number not found — add it to strengthen the verification and enable duplicate detection.",
  };
}

function checkInvoiceTotal(input: VerificationInput): CheckResult {
  const { price, taxAmount, total, quantity, discountAmount, deliveryCharge } = input.invoice;
  if (price !== null && price !== undefined && taxAmount !== null && taxAmount !== undefined && total !== null && total !== undefined) {
    // Ultra-advanced arithmetic: qty x price - discount + delivery + tax = total.
    // Every component is optional; only the provided ones shape the expectation.
    const qty = quantity && quantity > 0 ? quantity : 1;
    const discount = discountAmount && discountAmount > 0 ? discountAmount : 0;
    const delivery = deliveryCharge && deliveryCharge > 0 ? deliveryCharge : 0;
    const expected = qty * price - discount + delivery + taxAmount;
    const parts = [
      qty > 1 ? `${qty} x ${price.toFixed(2)}` : price.toFixed(2),
      discount > 0 ? `- ${discount.toFixed(2)} discount` : null,
      delivery > 0 ? `+ ${delivery.toFixed(2)} delivery` : null,
      `+ ${taxAmount.toFixed(2)} tax`,
    ].filter(Boolean).join(" ");
    const difference = Math.abs(total - expected);
    if (difference <= 1) {
      return {
        id: "invoice-total",
        name: "Invoice total",
        category: "integrity",
        result: "pass",
        severity: "low",
        explanation: `The invoice total (${total.toFixed(2)}) is consistent with ${parts} = ${expected.toFixed(2)}.`,
        expected: expected.toFixed(2),
        extracted: total.toFixed(2),
      };
    }
    return {
      id: "invoice-total",
      name: "Invoice total",
      category: "integrity",
      result: "mismatch",
      severity: "high",
      explanation: `The invoice total (${total.toFixed(2)}) does not match the computed amount (${parts} = ${expected.toFixed(2)}) — review the quantity, price, discount, delivery charge and tax amounts.`,
      expected: expected.toFixed(2),
      extracted: total.toFixed(2),
    };
  }
  return {
    id: "invoice-total",
    name: "Invoice total",
    category: "integrity",
    result: "missing",
    severity: "low",
    explanation: "Price, tax and total are not all present, so the invoice arithmetic could not be checked.",
  };
}

function checkWarrantyPeriod(input: VerificationInput): CheckResult {
  const months = input.product.warrantyMonths;
  if (months !== null && months !== undefined && months > 0) {
    return {
      id: "warranty-period",
      name: "Warranty period",
      category: "completeness",
      result: "pass",
      severity: "low",
      explanation: `A warranty period of ${months} months is registered for this product.`,
      expected: `${months} months`,
    };
  }
  return {
    id: "warranty-period",
    name: "Warranty period",
    category: "completeness",
    result: "missing",
    severity: "medium",
    explanation: "No warranty period is registered — set the product's warranty length to compute coverage dates.",
  };
}

function checkMissingInfo(input: VerificationInput, profile: CategoryProfile): CheckResult {
  const { invoice, product } = input;
  const missing: string[] = [];
  if (!present(invoice.invoiceNumber)) missing.push("invoice number");
  if (!invoice.purchaseDate && !product.purchaseDate) missing.push("purchase date");
  if (!present(invoice.modelNumber) && !present(product.modelNumber)) {
    missing.push(profile.modelLabel.toLowerCase());
  }
  if (!present(invoice.serialNumber) && !present(product.serialNumber)) {
    missing.push(profile.identifierLabel.toLowerCase());
  }
  if (invoice.total === null || invoice.total === undefined) missing.push("invoice total");
  if (profile.value === "vehicles") {
    if (!present(invoice.registrationNumber) && !present(product.registrationNumber)) {
      missing.push("registration number");
    }
  }
  if (missing.length > 0) {
    return {
      id: "missing-info",
      name: "Missing information",
      category: "completeness",
      result: "missing",
      severity: "medium",
      explanation: `Critical information is missing: ${missing.join(", ")}. Missing data limits automatic verification but does not indicate fraud.`,
    };
  }
  return {
    id: "missing-info",
    name: "Missing information",
    category: "completeness",
    result: "pass",
    severity: "low",
    explanation: "All critical fields are present across the document and the item registration.",
  };
}

async function checkDuplicateInvoice(input: VerificationInput): Promise<CheckResult> {
  const invoiceNumber = input.invoice.invoiceNumber;
  if (!present(invoiceNumber)) {
    return {
      id: "duplicate-invoice",
      name: "Duplicate invoice",
      category: "duplicate",
      result: "pass",
      severity: "low",
      explanation: "No invoice number is available for duplicate detection.",
    };
  }
  const duplicate = await db.invoice.findFirst({
    where: {
      invoiceNumber,
      ...(input.invoiceId ? { id: { not: input.invoiceId } } : {}),
    },
    select: { id: true, createdAt: true, fileName: true },
  });
  if (duplicate) {
    return {
      id: "duplicate-invoice",
      name: "Duplicate invoice",
      category: "duplicate",
      result: "mismatch",
      severity: "high",
      explanation: `Invoice number "${invoiceNumber}" was previously submitted (first seen ${formatIsoDate(duplicate.createdAt)}) — this requires review to confirm the documents are distinct.`,
      expected: "unique invoice number",
      extracted: invoiceNumber,
    };
  }
  return {
    id: "duplicate-invoice",
    name: "Duplicate invoice",
    category: "duplicate",
    result: "pass",
    severity: "low",
    explanation: `Invoice number "${invoiceNumber}" has not been submitted before.`,
  };
}

function checkOcrQuality(input: VerificationInput): CheckResult {
  const confidence = input.ocrConfidence;
  if (confidence === null || confidence === undefined) {
    return {
      id: "ocr-quality",
      name: "OCR quality",
      category: "quality",
      result: "warning",
      severity: "low",
      explanation: "No OCR confidence is available for this verification (manual entry or no OCR words).",
    };
  }
  if (confidence >= 0.7) {
    return {
      id: "ocr-quality",
      name: "OCR quality",
      category: "quality",
      result: "pass",
      severity: "low",
      confidence,
      explanation: `OCR confidence is ${Math.round(confidence * 100)}% — the extracted values are reliable.`,
    };
  }
  if (confidence >= 0.5) {
    return {
      id: "ocr-quality",
      name: "OCR quality",
      category: "quality",
      result: "warning",
      severity: "medium",
      confidence,
      explanation: `OCR confidence is only ${Math.round(confidence * 100)}% — some extracted values may be inaccurate.`,
    };
  }
  return {
    id: "ocr-quality",
    name: "OCR quality",
    category: "quality",
    result: "warning",
    severity: "high",
    confidence,
    explanation: `OCR confidence is very low (${Math.round(confidence * 100)}%) — manual review of the extracted values is recommended.`,
  };
}

// ---------------------------------------------------------------------------
// Multi-retailer intelligence checks
// ---------------------------------------------------------------------------

function checkRetailerDetection(input: VerificationInput): CheckResult {
  const retailer = input.invoice.retailer;
  if (retailer) {
    const confidence = retailer.confidence ?? 0;
    return {
      id: "retailer-detection",
      name: "Platform detection",
      category: "integrity",
      result: confidence >= 0.6 ? "pass" : "warning",
      severity: confidence >= 0.6 ? "low" : "medium",
      confidence,
      explanation:
        `The invoice layout matches ${retailer.name} (confidence ${Math.round(confidence * 100)}%) — ` +
        `field extraction used this platform's known invoice format.`,
      extracted: retailer.name,
    };
  }
  const hasOrderId = present(input.invoice.orderId);
  return {
    id: "retailer-detection",
    name: "Platform detection",
    category: "integrity",
    result: "pass",
    severity: "low",
    explanation: hasOrderId
      ? "No specific e-commerce platform matched this invoice — it was validated as a generic tax invoice."
      : "No specific e-commerce platform matched this invoice — generic invoice validation was used.",
  };
}

function checkGstin(input: VerificationInput): CheckResult {
  const gstin = input.invoice.gstin;
  if (!present(gstin)) {
    return {
      id: "gstin-checksum",
      name: "GSTIN validity",
      category: "integrity",
      result: "warning",
      severity: "low",
      explanation:
        "No seller GSTIN was found on the invoice. Small or unregistered sellers may issue valid invoices without a GSTIN — it does not affect the warranty check.",
    };
  }
  const validation = validateGstin(gstin);
  if (validation.valid) {
    return {
      id: "gstin-checksum",
      name: "GSTIN validity",
      category: "integrity",
      result: "pass",
      severity: "low",
      explanation: `Seller GSTIN ${gstin.toUpperCase()} passes the standard 15-character structure and the official mod-36 checksum (state code ${validation.stateCode}).`,
      extracted: gstin.toUpperCase(),
    };
  }
  if (validation.structureError) {
    return {
      id: "gstin-checksum",
      name: "GSTIN validity",
      category: "integrity",
      result: "warning",
      severity: "medium",
      explanation: `Seller GSTIN "${gstin}" has an invalid structure: ${validation.structureError}. If the invoice was scanned, an OCR error is possible — please compare with the original document.`,
      extracted: gstin.toUpperCase(),
    };
  }
  return {
    id: "gstin-checksum",
    name: "GSTIN validity",
    category: "integrity",
    result: "warning",
    severity: "medium",
    explanation: `Seller GSTIN ${gstin.toUpperCase()} looks structurally correct but ${validation.checksumError}. This often indicates a typo or OCR misread — please compare with the original invoice.`,
    extracted: gstin.toUpperCase(),
    expected: "valid GSTIN checksum",
  };
}

function checkOrderIdFormat(input: VerificationInput): CheckResult {
  const orderId = input.invoice.orderId;
  const retailerId = input.invoice.retailer?.id ?? null;
  if (!present(orderId)) {
    return {
      id: "order-id-format",
      name: "Order ID",
      category: "integrity",
      result: "warning",
      severity: "low",
      explanation:
        "No platform order id was found on the invoice. It is optional for warranty claims but strengthens platform-side verification.",
    };
  }
  const profile = retailerId ? findRetailer(retailerId) : null;
  const format = validateOrderIdFormat(orderId, retailerId);
  if (format && format.matches) {
    return {
      id: "order-id-format",
      name: "Order ID",
      category: "integrity",
      result: "pass",
      severity: "low",
      explanation: `Order ID "${orderId}" matches the real ${profile?.name} order-id format (${format.formatNote}).`,
      extracted: orderId,
    };
  }
  if (format && !format.matches) {
    return {
      id: "order-id-format",
      name: "Order ID",
      category: "integrity",
      result: "warning",
      severity: "medium",
      explanation: `Order ID "${orderId}" does not match the typical ${profile?.name} order-id format (${format.formatNote}). If it was scanned, verify for OCR errors; unusual formats can also occur after platform changes.`,
      extracted: orderId,
    };
  }
  return {
    id: "order-id-format",
    name: "Order ID",
    category: "integrity",
    result: "pass",
    severity: "low",
    explanation: `Order ID "${orderId}" is present on the invoice.`,
    extracted: orderId,
  };
}

function checkTaxRateSanity(input: VerificationInput): CheckResult {
  const { price, taxAmount, total } = input.invoice;
  if (price === null || price === undefined || taxAmount === null || taxAmount === undefined) {
    return {
      id: "tax-rate-sanity",
      name: "GST rate sanity",
      category: "integrity",
      result: "missing",
      severity: "low",
      explanation: "Price or tax amount is not available, so the GST rate could not be sanity-checked.",
    };
  }
  if (price <= 0) {
    return {
      id: "tax-rate-sanity",
      name: "GST rate sanity",
      category: "integrity",
      result: "missing",
      severity: "low",
      explanation: "Price is not positive, so the GST rate could not be sanity-checked.",
    };
  }
  const nearest = nearestGstSlab(price, taxAmount);
  if (nearest) {
    return {
      id: "tax-rate-sanity",
      name: "GST rate sanity",
      category: "integrity",
      result: "pass",
      severity: "low",
      explanation: `The implied GST rate (${nearest.impliedRate.toFixed(2)}%) matches the standard ${nearest.slab}% slab — consistent with Indian GST schedules.`,
      expected: `${nearest.slab}%`,
      extracted: `${nearest.impliedRate.toFixed(2)}%`,
    };
  }
  const implied = (taxAmount / price) * 100;
  return {
    id: "tax-rate-sanity",
    name: "GST rate sanity",
    category: "integrity",
    result: "warning",
    severity: "medium",
    explanation: `The implied GST rate (${implied.toFixed(2)}%) does not match a standard Indian GST slab (0, 0.25, 3, 5, 12, 18, 28%). Verify the price and tax amounts — a wrong value may have been extracted.`,
    expected: "a standard GST slab",
    extracted: `${implied.toFixed(2)}%`,
  };
}

// ---------------------------------------------------------------------------
// Category-aware identifier validation (genuine deterministic algorithms)
// ---------------------------------------------------------------------------

/** Standard Luhn checksum — used for 15-digit IMEI validation. */
function luhnValid(digits: string): boolean {
  const d = digits.replace(/\D/g, "");
  if (d.length === 0) return false;
  let sum = 0;
  let double = false;
  for (let i = d.length - 1; i >= 0; i--) {
    let digit = Number(d[i]);
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }
  return sum % 10 === 0;
}

/** ISO 3779 VIN transliteration (letters never include I/O/Q). */
const VIN_TRANSLIT: Record<string, number> = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2,
  L: 3, M: 4, N: 5, P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6,
  X: 7, Y: 8, Z: 9,
};
const VIN_WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

/** ISO 3779 VIN check-digit validation (position 9). */
function vinCheckDigitValid(vin: string): { structureOk: boolean; checksumOk: boolean } {
  const v = vin.toUpperCase();
  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(v)) return { structureOk: false, checksumOk: false };
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    const char = v[i];
    const value = /\d/.test(char) ? Number(char) : VIN_TRANSLIT[char];
    if (value === undefined) return { structureOk: false, checksumOk: false };
    sum += value * VIN_WEIGHTS[i];
  }
  const remainder = sum % 11;
  const expected = remainder === 10 ? "X" : String(remainder);
  return { structureOk: true, checksumOk: v[8] === expected };
}

/** Indian RC plate: MH12AB1234 / DL8CAF1234 (plus BH-series and older formats). */
const PLATE_PATTERN = /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}$/;

/** BIS hallmark unique ID: 6 alphanumeric characters. */
const HUID_PATTERN = /^[A-Z0-9]{6}$/;

/** Standard BIS karat / fineness marks. */
const KNOWN_PURITY = new Set([
  "24K", "23K", "22K", "21K", "20K", "18K", "14K", "10K", "9K", "8K",
  "999", "995", "958", "916", "875", "750", "585", "417", "375",
]);

function normalizeIdentifier(value: string): string {
  return value.toUpperCase().replace(/[\s._-]+/g, "");
}

/**
 * Format validation for the category's primary identifier
 * (IMEI Luhn for phones, ISO 3779 VIN checksum for vehicles, BIS HUID for jewellery).
 */
function checkIdentifierFormat(input: VerificationInput, profile: CategoryProfile): CheckResult {
  const identifierLabel = profile.identifierLabel;
  const id = "identifier-format";
  const name = `${identifierLabel} format`;
  const category = "integrity" as const;
  const onInvoice = input.invoice.serialNumber;
  const onProduct = input.product.serialNumber;
  const value = present(onInvoice) ? onInvoice : present(onProduct) ? onProduct : null;

  if (!value) {
    return {
      id,
      name,
      category,
      result: "warning",
      severity: "low",
      explanation: `No ${identifierLabel.toLowerCase()} is available — add it for ${profile.value === "vehicles" ? "vehicle identification" : "identification"} checks.`,
    };
  }

  const compact = normalizeIdentifier(value);

  if (profile.identifierFormat === "imei") {
    if (/^\d{15}$/.test(compact)) {
      if (luhnValid(compact)) {
        return {
          id,
          name,
          category,
          result: "pass",
          severity: "low",
          explanation: `The IMEI "${compact}" passes the standard Luhn checksum (15-digit structure, valid check digit).`,
          extracted: value,
        };
      }
      return {
        id,
        name,
        category,
        result: "warning",
        severity: "medium",
        explanation: `The IMEI "${compact}" has 15 digits but fails the Luhn checksum — possibly a typo or OCR misread. Please compare with the box or phone settings.`,
        extracted: value,
        expected: "valid IMEI checksum",
      };
    }
    // Non-IMEI serials (e.g. phone serial numbers) are acceptable identifiers too.
    return {
      id,
      name,
      category,
      result: "pass",
      severity: "low",
      explanation: `The identifier "${value}" is a device serial (IMEI is 15 digits; this may be the serial number). It will still be cross-checked against the invoice.`,
      extracted: value,
    };
  }

  if (profile.identifierFormat === "vin") {
    if (compact.length !== 17) {
      return {
        id,
        name,
        category,
        result: "warning",
        severity: "medium",
        explanation: `The chassis number "${value}" is ${compact.length} characters — a VIN is exactly 17. Short codes are usually engine/frame numbers, not VINs; please verify the source.`,
        extracted: value,
        expected: "17-character VIN",
      };
    }
    const { structureOk, checksumOk } = vinCheckDigitValid(compact);
    if (!structureOk) {
      return {
        id,
        name,
        category,
        result: "warning",
        severity: "medium",
        explanation: `The chassis number "${value}" contains characters (I/O/Q) that never appear in a VIN — likely an OCR misread of similar letters (1, O, 0). Please verify against the RC.`,
        extracted: value,
      };
    }
    if (checksumOk) {
      return {
        id,
        name,
        category,
        result: "pass",
        severity: "low",
        explanation: `The VIN "${compact}" is 17 characters and passes the ISO 3779 check digit (position 9) — structurally a valid VIN.`,
        extracted: value,
      };
    }
    return {
      id,
      name,
      category,
      result: "warning",
      severity: "medium",
      explanation: `The VIN "${compact}" is structurally correct but fails the ISO 3779 check digit. A small percentage of manufacturers do not use the check digit — compare with the RC before concluding anything.`,
      extracted: value,
      expected: "valid VIN check digit",
    };
  }

  if (profile.identifierFormat === "huid") {
    if (HUID_PATTERN.test(compact)) {
      return {
        id,
        name,
        category,
        result: "pass",
        severity: "low",
        explanation: `The BIS Hallmark ID "${compact}" is a valid 6-character alphanumeric HUID (hallmark unique ID).`,
        extracted: value,
      };
    }
    return {
      id,
      name,
      category,
      result: "warning",
      severity: "medium",
      explanation: `The hallmark ID "${value}" is not the expected 6-character alphanumeric HUID — it may be an older hallmark stamp or an OCR misread. Verify on the jewellery piece.`,
      extracted: value,
      expected: "6-character HUID",
    };
  }

  return {
    id,
    name,
    category,
    result: "pass",
    severity: "low",
    explanation: `The identifier "${value}" is present and will be cross-checked against the document.`,
    extracted: value,
  };
}

/** Vehicles — registration number: Indian plate format + invoice-vs-product match. */
function checkRegistrationNumber(input: VerificationInput): CheckResult {
  const invoiceReg = input.invoice.registrationNumber;
  const productReg = input.product.registrationNumber;
  const a = present(invoiceReg) ? normalizeIdentifier(invoiceReg) : null;
  const b = present(productReg) ? normalizeIdentifier(productReg) : null;

  if (a && b) {
    if (a === b) {
      const plateOk = PLATE_PATTERN.test(a);
      return {
        id: "registration-number",
        name: "Registration number",
        category: "consistency",
        result: "pass",
        severity: "low",
        explanation: `The registration number "${a}" matches on the document and the registered vehicle${plateOk ? " and follows the Indian plate format" : ""}.`,
        expected: productReg ?? undefined,
        extracted: invoiceReg ?? undefined,
      };
    }
    return {
      id: "registration-number",
      name: "Registration number",
      category: "consistency",
      result: "mismatch",
      severity: "high",
      explanation: `The registration number on the document ("${a}") differs from the registered vehicle ("${b}") — verify which vehicle the document belongs to.`,
      expected: productReg ?? undefined,
      extracted: invoiceReg ?? undefined,
    };
  }
  const plateSide = a ? "document" : b ? "registered vehicle" : null;
  const plate = a ?? b;
  if (plateSide) {
    return {
      id: "registration-number",
      name: "Registration number",
      category: "completeness",
      result: "missing",
      severity: "medium",
      explanation: `Registration number "${plate}" is available on the ${plateSide} only — add it on the other side for a stronger claim check.`,
      expected: productReg ?? undefined,
      extracted: invoiceReg ?? undefined,
    };
  }
  return {
    id: "registration-number",
    name: "Registration number",
    category: "completeness",
    result: "warning",
    severity: "low",
    explanation: "No registration number was provided — the RC plate (e.g. MH12AB1234) strengthens vehicle claim verification.",
  };
}

/** Vehicles — engine number: invoice vs product. */
function checkEngineNumber(input: VerificationInput): CheckResult {
  const invoiceEngine = input.invoice.engineNumber;
  const productEngine = input.product.engineNumber;
  const a = present(invoiceEngine) ? normalizeIdentifier(invoiceEngine) : null;
  const b = present(productEngine) ? normalizeIdentifier(productEngine) : null;
  if (a && b) {
    if (a === b) {
      return {
        id: "engine-number",
        name: "Engine number",
        category: "consistency",
        result: "pass",
        severity: "low",
        explanation: `The engine number "${a}" matches on the document and the registered vehicle.`,
        expected: productEngine ?? undefined,
        extracted: invoiceEngine ?? undefined,
      };
    }
    return {
      id: "engine-number",
      name: "Engine number",
      category: "consistency",
      result: "mismatch",
      severity: "high",
      explanation: `The engine number on the document ("${a}") differs from the registered vehicle ("${b}") — verify the source of the document.`,
      expected: productEngine ?? undefined,
      extracted: invoiceEngine ?? undefined,
    };
  }
  return missingSideCheck(
    "engine-number",
    "Engine number",
    "consistency",
    "Engine number",
    invoiceEngine,
    productEngine
  );
}

/** Jewellery — purity (karat) standard + invoice-vs-product, and gross weight tolerance. */
function checkPurityAndWeight(input: VerificationInput): CheckResult[] {
  const invoicePurity = present(input.invoice.purity)
    ? input.invoice.purity?.toUpperCase().replace(/\s/g, "") ?? null
    : null;
  const productPurity = present(input.product.purity)
    ? input.product.purity?.toUpperCase().replace(/\s/g, "") ?? null
    : null;
  const results: CheckResult[] = [];

  // --- Purity ---
  if (invoicePurity || productPurity) {
    const purityKnown = (p: string) => KNOWN_PURITY.has(p);
    if (invoicePurity && productPurity) {
      if (invoicePurity === productPurity) {
        results.push({
          id: "purity",
          name: "Purity (karat)",
          category: "consistency",
          result: "pass",
          severity: "low",
          explanation: `The purity "${invoicePurity}" matches on the bill and the registered item${purityKnown(invoicePurity) ? " and is a standard BIS karat/fineness mark" : ""}.`,
          expected: productPurity,
          extracted: invoicePurity,
        });
      } else {
        results.push({
          id: "purity",
          name: "Purity (karat)",
          category: "consistency",
          result: "mismatch",
          severity: "high",
          explanation: `The purity on the bill ("${invoicePurity}") differs from the registered item ("${productPurity}") — for gold claims this is a significant inconsistency that must be resolved.`,
          expected: productPurity,
          extracted: invoicePurity,
        });
      }
    } else {
      const side = invoicePurity ? "bill" : "registered item";
      results.push({
        id: "purity",
        name: "Purity (karat)",
        category: "completeness",
        result: "missing",
        severity: "medium",
        explanation: `Purity is available on the ${side} only — complete it on the other side for a stronger verification.`,
        expected: productPurity ?? undefined,
        extracted: invoicePurity ?? undefined,
      });
    }
  } else {
    results.push({
      id: "purity",
      name: "Purity (karat)",
      category: "completeness",
      result: "warning",
      severity: "medium",
      explanation: "No purity/karat is stated — for gold and silver items the BIS purity (e.g. 22K / 916) is central to claim value.",
    });
  }

  // --- Gross weight ---
  const invoiceWeight = input.invoice.weightGrams;
  const productWeight = input.product.weightGrams;
  if (invoiceWeight !== null && invoiceWeight !== undefined && productWeight !== null && productWeight !== undefined) {
    const difference = Math.abs(invoiceWeight - productWeight);
    if (invoiceWeight <= 0 || productWeight <= 0) {
      results.push({
        id: "gross-weight",
        name: "Gross weight",
        category: "integrity",
        result: "warning",
        severity: "medium",
        explanation: "A non-positive weight was provided — verify the weighing details on the bill.",
        expected: `${productWeight} g`,
        extracted: `${invoiceWeight} g`,
      });
    } else if (difference <= 0.5) {
      results.push({
        id: "gross-weight",
        name: "Gross weight",
        category: "consistency",
        result: "pass",
        severity: "low",
        explanation: `The gross weight on the bill (${invoiceWeight.toFixed(3)} g) matches the registered item (${productWeight.toFixed(3)} g) within the 0.5 g tolerance.`,
        expected: `${productWeight.toFixed(3)} g`,
        extracted: `${invoiceWeight.toFixed(3)} g`,
      });
    } else if (difference <= 2) {
      results.push({
        id: "gross-weight",
        name: "Gross weight",
        category: "consistency",
        result: "warning",
        severity: "medium",
        explanation: `The gross weight differs by ${difference.toFixed(3)} g (bill ${invoiceWeight.toFixed(3)} g vs item ${productWeight.toFixed(3)} g) — wear, polish or scale calibration can cause small differences; verify with a jeweller's scale.`,
        expected: `${productWeight.toFixed(3)} g`,
        extracted: `${invoiceWeight.toFixed(3)} g`,
      });
    } else {
      results.push({
        id: "gross-weight",
        name: "Gross weight",
        category: "consistency",
        result: "mismatch",
        severity: "high",
        explanation: `The gross weight differs by ${difference.toFixed(3)} g (bill ${invoiceWeight.toFixed(3)} g vs item ${productWeight.toFixed(3)} g) — a large weight difference must be explained before a claim.`,
        expected: `${productWeight.toFixed(3)} g`,
        extracted: `${invoiceWeight.toFixed(3)} g`,
      });
    }
  } else if (invoiceWeight !== null && invoiceWeight !== undefined) {
    results.push({
      id: "gross-weight",
      name: "Gross weight",
      category: "completeness",
      result: "missing",
      severity: "low",
      explanation: `The bill states ${invoiceWeight.toFixed(3)} g gross weight — add it to the registered item for weight cross-checking.`,
      extracted: `${invoiceWeight.toFixed(3)} g`,
    });
  }

  return results;
}

// ---------------------------------------------------------------------------
// Aggregation
// ---------------------------------------------------------------------------

export async function runChecks(input: VerificationInput): Promise<CheckResult[]> {
  const profile = categoryProfile(input.product.category);
  const checks: CheckResult[] = [
    checkRetailerDetection(input),
    checkProductName(input),
    checkBrand(input),
    checkModelNumber(input, profile),
    checkSerialNumber(input, profile),
    checkPurchaseDate(input),
    checkInvoiceNumber(input),
    checkOrderIdFormat(input),
    checkGstin(input),
    checkInvoiceTotal(input),
    checkTaxRateSanity(input),
    checkWarrantyPeriod(input),
    checkMissingInfo(input, profile),
    await checkDuplicateInvoice(input),
    checkOcrQuality(input),
  ];

  // Category-specific intelligence.
  if (profile.identifierFormat !== "generic") {
    checks.push(checkIdentifierFormat(input, profile));
  }
  if (profile.value === "vehicles") {
    checks.push(checkRegistrationNumber(input));
    checks.push(checkEngineNumber(input));
  }
  if (profile.value === "jewellery") {
    checks.push(...checkPurityAndWeight(input));
  }

  return checks;
}

export interface AggregationResult {
  overallStatus: VerificationStatus;
  counts: {
    matched: number;
    mismatched: number;
    missing: number;
    warnings: number;
  };
}

const SEVERITY_RANK: Record<CheckResult["severity"], number> = {
  low: 0,
  medium: 1,
  high: 2,
};

export function aggregateChecks(checks: CheckResult[]): AggregationResult {
  const counts = {
    matched: 0,
    mismatched: 0,
    missing: 0,
    warnings: 0,
  };
  for (const check of checks) {
    if (check.result === "pass") counts.matched += 1;
    else if (check.result === "mismatch") counts.mismatched += 1;
    else if (check.result === "missing") counts.missing += 1;
    else counts.warnings += 1;
  }
  let overallStatus: VerificationStatus = "verified";
  if (counts.mismatched > 0) {
    overallStatus = "flagged";
  } else if (
    counts.missing > 0 ||
    checks.some(
      (check) => check.result === "warning" && SEVERITY_RANK[check.severity] >= SEVERITY_RANK.medium
    )
  ) {
    overallStatus = "manual_review";
  }
  return { overallStatus, counts };
}

export function recommendedActionFor(status: VerificationStatus): string {
  switch (status) {
    case "verified":
      return "All checks passed — proceed with the warranty claim.";
    case "flagged":
      return "Review the highlighted inconsistencies and provide supporting documents before proceeding with the claim.";
    default:
      return "Confirm the missing or low-confidence information manually before proceeding with the claim.";
  }
}

export function buildSummary(
  status: VerificationStatus,
  counts: AggregationResult["counts"],
  warranty: { status: string; eligibility: Eligibility; daysRemaining: number | null }
): string {
  const warrantySentence = (() => {
    switch (warranty.status) {
      case "active":
        return ` The warranty is active with ${warranty.daysRemaining ?? 0} days remaining.`;
      case "expired":
        return " The warranty period has ended, so the claim is not eligible.";
      case "not_started":
        return " The warranty period has not started yet.";
      default:
        return "";
    }
  })();
  switch (status) {
    case "verified":
      return `All ${counts.matched} checks passed — the invoice and product details are consistent.${warrantySentence}`;
    case "flagged":
      return `${counts.mismatched} inconsistency${counts.mismatched === 1 ? "" : "ies"} found that require${counts.mismatched === 1 ? "s" : ""} review. This does not by itself indicate fraud.${warrantySentence}`;
    default:
      return `The verification could not complete automatically: ${counts.missing} missing and ${counts.warnings} low-confidence item${counts.missing + counts.warnings === 1 ? "" : "s"} need manual confirmation.${warrantySentence}`;
  }
}
