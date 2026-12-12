// ClaimCheck AI — document ingestion pipeline:
// load -> preprocess (images) -> OCR/PDF text -> field identification ->
// validation -> persistence. Collects per-stage timings.

import { db } from "@/lib/db";
import { logAudit } from "@/lib/server/audit";
import {
  identifyFields,
  ocrImage,
  parseAmount,
  parseDateToDate,
  preprocessImage,
  extractPdfText,
} from "@/lib/server/extraction";
import { detectRetailer, findRetailer, validateGstin, type RetailerDetection } from "@/lib/server/retailers";
import { aiExtractInvoiceFields, mergeAiFields } from "@/lib/server/ai-assist";
import { DEFAULT_SETTINGS, getAppSettings } from "@/lib/server/settings";
import {
  ALLOWED_MIME_TYPES,
  magicBytesMatch,
  storeFile,
  storedExtensionFromName,
  type StoredExtension,
} from "@/lib/server/storage";
import { HttpError } from "@/lib/server/errors";
import type { ExtractedField, PipelineStage, UploadResult } from "@/lib/types";

export const MAX_INVOICE_BYTES = 10 * 1024 * 1024; // 10MB

export interface UploadPipelineInput {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
  aiAssist: boolean;
  isDemo?: boolean;
  /** Owning account — used for per-user settings lookups. */
  userId?: string;
  /** Platform (retailer id) the user selected in the wizard — cross-checked, never trusted. */
  platformHint?: string | null;
  /** Product category the user selected in the wizard (e.g. electronics, vehicles). */
  categoryHint?: string | null;
}

export interface UploadPipelineOutput {
  invoiceId: string;
  uploadResult: UploadResult;
}

class StageTracker {
  stages: PipelineStage[] = [];
  private stageStart = Date.now();

  push(stage: string, status: PipelineStage["status"], detail: string): void {
    const ms = Date.now() - this.stageStart;
    this.stageStart = Date.now();
    this.stages.push({ stage, status, detail, ms });
  }
}

function validateInput(input: UploadPipelineInput): StoredExtension {
  const declared = ALLOWED_MIME_TYPES[input.mimeType.toLowerCase()];
  if (!declared) {
    throw new HttpError(400, "Unsupported file type. Please upload a PDF, PNG or JPEG invoice.");
  }
  if (input.buffer.length === 0) {
    throw new HttpError(400, "The uploaded file is empty.");
  }
  if (input.buffer.length > MAX_INVOICE_BYTES) {
    throw new HttpError(400, "The file is too large. Invoices must be 10MB or smaller.");
  }
  const byName = input.fileName ? storedExtensionFromName(input.fileName) : null;
  const extension = byName ?? declared;
  if (!magicBytesMatch(input.buffer, extension)) {
    throw new HttpError(400, "The file content does not match its type. Please upload a valid PDF, PNG or JPEG invoice.");
  }
  return extension;
}

export async function processUpload(
  input: UploadPipelineInput
): Promise<UploadPipelineOutput> {
  const extension = validateInput(input);
  const tracker = new StageTracker();
  const warnings: string[] = [];
  const isImage = extension !== "pdf";

  // Stage 1 — document loading (persisted immediately, before OCR).
  const stored = storeFile(input.buffer, extension);
  tracker.push(
    "Document loaded",
    "ok",
    `${extension.toUpperCase()} document, ${(input.buffer.length / 1024).toFixed(0)}KB stored`
  );

  // Stage 2 — image preprocessing (images only).
  let ocrBuffer = input.buffer;
  if (isImage) {
    try {
      const processed = await preprocessImage(input.buffer);
      ocrBuffer = processed.buffer;
      tracker.push("Image preprocessing", "ok", processed.detail);
    } catch {
      tracker.push("Image preprocessing", "failed", "preprocessing failed; original image used");
    }
  } else {
    tracker.push("Image preprocessing", "skipped", "PDF documents skip image preprocessing");
  }

  // Stage 3 — text extraction.
  let text = "";
  let ocrConfidence: number | null = null;
  if (isImage) {
    try {
      const result = await ocrImage(ocrBuffer);
      text = result.text;
      ocrConfidence = result.confidence;
      tracker.push(
        "OCR extraction",
        "ok",
        `tesseract OCR completed${ocrConfidence !== null ? `, confidence ${(ocrConfidence * 100).toFixed(0)}%` : ""}`
      );
    } catch {
      tracker.push("OCR extraction", "failed", "OCR could not read the image");
      warnings.push("OCR could not read the image — please enter the invoice details manually.");
    }
    tracker.push("Text extraction (PDF)", "skipped", "not a PDF document");
  } else {
    tracker.push("OCR extraction", "skipped", "PDF text layer used directly — OCR not required");
    try {
      text = await extractPdfText(input.buffer);
      ocrConfidence = 0.97;
      tracker.push("Text extraction (PDF)", "ok", `embedded text layer read`);
    } catch {
      tracker.push("Text extraction (PDF)", "failed", "PDF text layer could not be read");
      warnings.push("The PDF text layer could not be read — please enter the invoice details manually.");
    }
  }

  // Stage 3b — optional AI-assisted extraction (images only, consented).
  let extractionMode: "local" | "ai-assisted" = "local";
  // Stage 3c — retailer (platform) detection from the raw text,
  // cross-checked against the user's wizard selection when provided.
  const retailerDetection: RetailerDetection = detectRetailer(text);
  const hintProfile = input.platformHint ? findRetailer(input.platformHint) : null;
  let platformStageDetail: string;
  if (retailerDetection.profile) {
    platformStageDetail = `${retailerDetection.profile.name} matched (${Math.round(retailerDetection.confidence * 100)}%) — ${retailerDetection.signals.length} signal${retailerDetection.signals.length === 1 ? "" : "s"}`;
    if (hintProfile) {
      if (hintProfile.id === retailerDetection.profile.id) {
        platformStageDetail += " — matches your selection";
        retailerDetection.signals = [...retailerDetection.signals, "user-selected platform confirmed by document signals"];
      } else {
        warnings.push(
          `You selected ${hintProfile.name}, but the document signals match ${retailerDetection.profile.name}. Please double-check the platform before continuing.`
        );
        platformStageDetail += ` — you selected ${hintProfile.name}`;
      }
    }
  } else if (hintProfile) {
    // No platform signature found: the selection is context only, not evidence.
    platformStageDetail = `no platform signature detected — your selection (${hintProfile.name}) is recorded as context, not proof`;
  } else {
    platformStageDetail = "no known e-commerce platform matched — generic invoice validation used";
  }
  tracker.push(
    "Platform detection",
    retailerDetection.profile || hintProfile ? "ok" : "skipped",
    platformStageDetail
  );

  // Stage 3d — retailer-aware field identification.
  let fields = identifyFields(
    text,
    isImage ? "ocr" : "pdf-text",
    ocrConfidence,
    retailerDetection
  );
  if (input.aiAssist) {
    const settings = input.userId
      ? await getAppSettings(input.userId)
      : DEFAULT_SETTINGS;
    if (!settings.ai.enableAiAssist || !settings.ai.consentGiven) {
      warnings.push("AI-assisted extraction is disabled in settings — local extraction was used.");
    } else if (!isImage) {
      warnings.push("AI-assisted extraction is not supported for PDF documents — embedded text was used.");
    } else {
      try {
        const ai = await aiExtractInvoiceFields(
          ocrBuffer,
          extension === "png" ? "image/png" : "image/jpeg"
        );
        fields = mergeAiFields(fields, ai.fields);
        extractionMode = "ai-assisted";
        tracker.push("AI-assisted extraction", "ok", "AI fields merged over local OCR");
      } catch {
        warnings.push("AI-assisted extraction is temporarily unavailable — local extraction was used instead.");
        tracker.push("AI-assisted extraction", "failed", "fell back to local extraction");
      }
    }
  }

  // Stage 4 — field identification.
  const foundCount = fields.filter((field) => field.value).length;
  tracker.push(
    "Field identification",
    "ok",
    `${foundCount} of ${fields.length} fields identified from ${isImage ? "OCR text" : "PDF text"}`
  );

  // Stage 5 — validation (numeric/date sanity + GSTIN structure).
  const validationWarnings = validateFields(fields);
  const gstinValue = valueOfLater(fields, "gstin");
  if (gstinValue) {
    const gstin = validateGstin(gstinValue);
    if (gstin.structureError) {
      validationWarnings.push(`Seller GSTIN structure looks invalid: ${gstin.structureError}. Please double-check it.`);
    } else if (gstin.checksumError) {
      validationWarnings.push(`Seller GSTIN ${gstinValue.toUpperCase()} ${gstin.checksumError} — if this document was scanned, the last character may be an OCR error.`);
    }
  }
  warnings.push(...validationWarnings);
  tracker.push(
    "Validation",
    "ok",
    validationWarnings.length === 0
      ? "numeric and date fields passed sanity checks"
      : `${validationWarnings.length} field${validationWarnings.length > 1 ? "s" : ""} need review`
  );

  // Persist the invoice row.
  const valueOf = (key: ExtractedField["key"]): string =>
    fields.find((field) => field.key === key)?.value ?? "";
  const textValue = (key: ExtractedField["key"]): string | null => {
    const value = valueOf(key).trim();
    return value ? value : null;
  };
  const numericValue = (key: ExtractedField["key"]): number | null => {
    const value = valueOf(key);
    return value ? parseAmount(value) : null;
  };

  const invoice = await db.invoice.create({
    data: {
      userId: input.userId ?? null,
      invoiceNumber: textValue("invoiceNumber"),
      purchaseDate: parseDateToDate(valueOf("purchaseDate")),
      sellerName: textValue("sellerName"),
      customerName: textValue("customerName"),
      productName: textValue("productName"),
      brand: textValue("brand"),
      modelNumber: textValue("modelNumber"),
      serialNumber: textValue("serialNumber"),
      price: numericValue("price"),
      taxAmount: numericValue("taxAmount"),
      total: numericValue("total"),
      retailer: retailerDetection.profile?.id ?? null,
      retailerConfidence: retailerDetection.profile ? retailerDetection.confidence : null,
      orderId: textValue("orderId"),
      gstin: textValue("gstin")?.toUpperCase() ?? null,
      registrationNumber: textValue("registrationNumber")?.toUpperCase() ?? null,
      engineNumber: textValue("engineNumber")?.toUpperCase() ?? null,
      purity: textValue("purity")?.toUpperCase() ?? null,
      weightGrams: numericValue("weightGrams"),
      ocrConfidence,
      extractionMode,
      rawText: text.slice(0, 4000),
      filePath: stored.storedName,
      fileName: input.fileName || `invoice.${extension}`,
      fileType: extension,
      fileSize: input.buffer.length,
      isDemo: input.isDemo ?? false,
    },
  });

  await logAudit("invoice.upload", "Invoice", invoice.id, {
    fileType: extension,
    sizeBytes: input.buffer.length,
    extractionMode,
  }, input.userId ?? null);

  const uploadResult: UploadResult = {
    documentId: invoice.id,
    fileName: invoice.fileName,
    fileType: extension,
    sizeBytes: input.buffer.length,
    extractionMode,
    ocrConfidence,
    fields,
    rawTextPreview: text.slice(0, 600),
    pipeline: tracker.stages,
    warnings,
    retailer: retailerDetection.profile
      ? {
          id: retailerDetection.profile.id,
          name: retailerDetection.profile.name,
          kind: retailerDetection.profile.kind,
          confidence: retailerDetection.confidence,
          signals: retailerDetection.signals,
        }
      : null,
  };

  return { invoiceId: invoice.id, uploadResult };
}

function valueOfLater(fields: ExtractedField[], key: ExtractedField["key"]): string {
  return fields.find((field) => field.key === key)?.value ?? "";
}

function validateFields(fields: ExtractedField[]): string[] {
  const warnings: string[] = [];
  for (const field of fields) {
    if (!field.value) continue;
    if (field.key === "purchaseDate" && parseDateToDate(field.value) === null) {
      warnings.push("The purchase date could not be interpreted — please verify it manually.");
      continue;
    }
    if (
      (field.key === "price" || field.key === "taxAmount" || field.key === "total") &&
      parseAmount(field.value) === null
    ) {
      warnings.push(`${field.label} could not be read as a number — please verify it manually.`);
    }
  }
  const price = parseAmount(fields.find((f) => f.key === "price")?.value ?? "");
  const tax = parseAmount(fields.find((f) => f.key === "taxAmount")?.value ?? "");
  const total = parseAmount(fields.find((f) => f.key === "total")?.value ?? "");
  if (price !== null && tax !== null && total !== null) {
    if (Math.abs(total - (price + tax)) > 1) {
      warnings.push("The invoice total does not match price plus tax — please review the amounts.");
    }
  }
  for (const field of fields) {
    if (
      (field.key === "price" || field.key === "taxAmount" || field.key === "total") &&
      field.value
    ) {
      const amount = parseAmount(field.value);
      if (amount !== null && amount < 0) {
        warnings.push(`${field.label} is negative — please verify the amount.`);
      }
    }
  }
  return warnings;
}
