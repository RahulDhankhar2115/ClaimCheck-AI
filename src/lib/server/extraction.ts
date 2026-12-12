// ClaimCheck AI — document text extraction (OCR / PDF text layer) and
// label-based field identification with flexible date parsing.

import path from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import type { ExtractedField, ExtractFieldKey } from "@/lib/types";
import { findGstinInText, extractAnyOrderId, type RetailerDetection } from "@/lib/server/retailers";

// ---------------------------------------------------------------------------
// Flexible date parsing
// ---------------------------------------------------------------------------

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function monthIndex(token: string): number | null {
  const key = token.slice(0, 3).toLowerCase();
  return MONTHS[key] ?? null;
}

function resolveYear(raw: string): number {
  const year = Number.parseInt(raw, 10);
  if (raw.length === 2) return year >= 70 ? 1900 + year : 2000 + year;
  return year;
}

/** Parse a date string in common invoice formats to a Date (UTC midnight). */
export function parseDateToDate(raw: string): Date | null {
  const value = raw.trim();
  if (!value) return null;

  let d: number | null = null;
  let m: number | null = null;
  let y: number | null = null;

  const dmy = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/.exec(value);
  const ymd = /^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/.exec(value);
  const dMonY = /^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?\s+(\d{2}|\d{4})$/.exec(
    value
  );
  const monDY = /^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{2}|\d{4})$/.exec(
    value
  );

  if (dmy) {
    d = Number(dmy[1]);
    m = Number(dmy[2]);
    y = resolveYear(dmy[3]);
  } else if (ymd) {
    y = Number(ymd[1]);
    m = Number(ymd[2]);
    d = Number(ymd[3]);
  } else if (dMonY) {
    d = Number(dMonY[1]);
    m = monthIndex(dMonY[2]);
    y = resolveYear(dMonY[3]);
  } else if (monDY) {
    m = monthIndex(monDY[1]);
    d = Number(monDY[2]);
    y = resolveYear(monDY[3]);
  } else {
    return null;
  }

  if (d === null || m === null || y === null) return null;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2100) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date;
}

/** Spec helper: flexible date parse returning an ISO string or null. */
export function parseDateFlexible(raw: string): string | null {
  const date = parseDateToDate(raw);
  return date ? date.toISOString() : null;
}

/** Parse any date input (Date, ISO string, or flexible format) to a Date. */
export function parseDateInput(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value !== "string" || !value.trim()) return null;
  const trimmed = value.trim();
  // ISO strings (date-only or with time) are handled by the Date parser.
  if (/^\d{4}-\d{2}-\d{2}([T ].*)?$/.test(trimmed)) {
    const iso = new Date(trimmed);
    return Number.isNaN(iso.getTime()) ? null : iso;
  }
  return parseDateToDate(trimmed);
}

// ---------------------------------------------------------------------------
// Numeric parsing with currency stripping
// ---------------------------------------------------------------------------

/** Remove currency tokens (₹, Rs., Rs, INR, $) and digit group commas. */
export function stripCurrency(raw: string): string {
  return raw
    .replace(/(?:rs\.?|inr)\s*/gi, " ")
    .replace(/[₹$€£]/g, " ")
    .replace(/(\d),(\d{3})\b/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}

/** Extract the last numeric value from a field value string. */
export function parseAmount(raw: string): number | null {
  const cleaned = stripCurrency(raw);
  const numbers = /-?\d+(?:\.\d+)?/g;
  let last: string | null = null;
  let match: RegExpExecArray | null;
  while ((match = numbers.exec(cleaned)) !== null) last = match[0];
  if (last === null) return null;
  const parsed = Number.parseFloat(last);
  return Number.isFinite(parsed) ? parsed : null;
}

// ---------------------------------------------------------------------------
// Field identification rules
// ---------------------------------------------------------------------------

interface FieldRule {
  key: ExtractFieldKey;
  label: string;
  pattern: RegExp;
  numeric: boolean;
}

const FIELD_RULES: FieldRule[] = [
  {
    key: "invoiceNumber",
    label: "Invoice Number",
    pattern: /\binvoice\s*(?:no\.?|number|#)?\s*[:#\-]?\s*/i,
    numeric: false,
  },
  {
    key: "purchaseDate",
    label: "Purchase Date",
    pattern: /\b(?:purchase\s*date|invoice\s*date|bill\s*date|order\s*date|date)\s*[:\-]?\s*/i,
    numeric: false,
  },
  {
    key: "sellerName",
    label: "Seller Name",
    pattern: /\b(?:sold\s*by|seller|dealer|retailer|store|merchant|vendor|supplier|issued\s*by)\s*[:\-]?\s*/i,
    numeric: false,
  },
  {
    key: "customerName",
    label: "Customer Name",
    pattern: /\b(?:billed\s*to|sold\s*to|customer|buyer)\s*[:\-]?\s*/i,
    numeric: false,
  },
  {
    key: "productName",
    label: "Product Name",
    pattern:
      /\b(?:product\s*name|product\s*desc(?:ription)?|item\s*name|item\s*desc(?:ription)?|description|product|goods)\s*[:\-]?\s*/i,
    numeric: false,
  },
  {
    key: "brand",
    label: "Brand",
    pattern: /\b(?:brand|make)\s*[:\-]?\s*/i,
    numeric: false,
  },
  {
    key: "modelNumber",
    label: "Model Number",
    pattern: /\b(?:model|variant)\s*(?:no\.?|number|#)?\s*[:\-]?\s*/i,
    numeric: false,
  },
  {
    // The primary identifier per category: serial (generic), chassis (vehicles),
    // IMEI (phones), BIS hallmark ID (jewellery). One field, many labels.
    key: "serialNumber",
    label: "Serial / Identifier",
    pattern:
      /\b(?:serial|chassis|imei|hallmark)\s*(?:no\.?|number|#|id|code)?\s*(?:\((?:huid|vin|imei)\))?\s*[:\-]?\s*/i,
    numeric: false,
  },
  {
    key: "price",
    label: "Unit Price",
    pattern: /\b(?:unit\s*price|price|rate)\s*[:\-]?\s*/i,
    numeric: true,
  },
  {
    key: "taxAmount",
    label: "Tax Amount",
    pattern: /\b(?:total\s*tax|tax\s*amount|tax\s*value|gst\s*amount|igst|cgst|sgst|utgst|tax|gst|vat)\s*[:\-]?\s*/i,
    numeric: true,
  },
  {
    key: "total",
    label: "Total Amount",
    pattern:
      /\b(?:grand\s*total|total\s*order\s*value|order\s*total|total\s*amount|total\s*paid|amount\s*payable|net\s*payable|amount\s*paid|invoice\s*value|net\s*amount|bill\s*amount|to\s*pay|total)\s*[:\-]?\s*/i,
    numeric: true,
  },
  {
    key: "orderId",
    label: "Order ID",
    // Keyword is REQUIRED (id/no/number/#) so "Order Total:" never matches.
    pattern: /\border\s*(?:id|no\.?|number|#)\s*[:#\-]?\s*/i,
    numeric: false,
  },
  {
    key: "gstin",
    label: "Seller GSTIN",
    pattern: /\b(?:gstin|gst)\s*(?:\/\s*uin)?\s*(?:reg(?:istration)?\s*)?(?:number|no\.?|#)?\s*[:#\-]?\s*/i,
    numeric: false,
  },
  {
    // Vehicles — RC / dealer invoice registration plate.
    key: "registrationNumber",
    label: "Registration No",
    pattern: /\b(?:regn|registration)\s*(?:no\.?|number|#)?\s*[:\-]?\s*/i,
    numeric: false,
  },
  {
    // Vehicles — engine number on dealer invoices.
    key: "engineNumber",
    label: "Engine No",
    pattern: /\bengine\s*(?:no\.?|number|#)?\s*[:\-]?\s*/i,
    numeric: false,
  },
  {
    // Jewellery — purity / fineness (22K, 916 …).
    key: "purity",
    label: "Purity",
    pattern: /\b(?:purity|karat|krt|fineness)\s*[:\-]?\s*/i,
    numeric: false,
  },
  {
    // Jewellery — gross weight in grams.
    key: "weightGrams",
    label: "Gross Weight",
    pattern: /\b(?:gross|net)\s*weight\s*[:\-]?\s*/i,
    numeric: true,
  },
  {
    // Extended invoice intelligence — quantities, charges and payment details.
    key: "quantity",
    label: "Quantity",
    pattern: /\b(?:qty|quantity|nos\.?|units?)\s*[:\-]?\s*/i,
    numeric: true,
  },
  {
    key: "discountAmount",
    label: "Discount / Savings",
    pattern: /\b(?:discount|savings|promo(?:tion)?|coupon|offer|cashback)\s*(?:amount|value)?\s*[:\-]?\s*/i,
    numeric: true,
  },
  {
    key: "deliveryCharge",
    label: "Delivery / Shipping Charge",
    pattern: /\b(?:delivery|shipping|handling|packaging|freight|courier)\s*(?:charge|fee|fee\s*paid|charges)?\s*[:\-]?\s*/i,
    numeric: true,
  },
  {
    key: "paymentMode",
    label: "Payment Mode",
    pattern: /\b(?:paid\s*(?:via|by|through)|payment\s*(?:method|mode)|mode\s*of\s*payment|paid\s*using)\s*[:\-]?\s*/i,
    numeric: false,
  },
  {
    key: "sellerPhone",
    label: "Seller Phone",
    pattern: /\b(?:phone|mobile|tel(?:ephone)?|contact\s*no)\s*[:\-]?\s*/i,
    numeric: false,
  },
  {
    key: "hsnSac",
    label: "HSN / SAC Code",
    pattern: /\b(?:hsn(?:\/sac)?\s*(?:code|no\.?)?|sac\s*code)\s*[:\-]?\s*/i,
    numeric: false,
  },
  {
    key: "ean",
    label: "EAN / Barcode",
    pattern: /\b(?:ean|upc|bar\s*code|barcode)\s*(?:no\.?|number|#)?\s*[:\-]?\s*/i,
    numeric: false,
  },
  {
    key: "fssai",
    label: "FSSAI License",
    pattern: /\bfssai\s*(?:lic(?:ense|ence)?\.?|lic\s*no\.?|reg(?:istration)?\s*(?:no\.?)?)?\s*[:#\-]?\s*/i,
    numeric: false,
  },
  {
    key: "batchNumber",
    label: "Batch / Lot Number",
    pattern: /\b(?:batch|lot|b\.?no|b\s*no)\s*(?:no\.?|number|#)?\s*[:\-]?\s*/i,
    numeric: false,
  },
  {
    key: "expiryDate",
    label: "Expiry / Best Before",
    pattern: /\b(?:expiry|exp\.?\s*date|best\s*before|use\s*by)\s*(?:date)?\s*[:\-]?\s*/i,
    numeric: false,
  },
  {
    key: "warrantyOnInvoice",
    label: "Warranty Stated on Invoice",
    pattern: /\bwarranty\s*(?:period|duration)?\s*[:\-]?\s*/i,
    numeric: false,
  },
];

const NUMERIC_KEYS: ReadonlySet<ExtractFieldKey> = new Set([
  "price",
  "taxAmount",
  "total",
  "weightGrams",
  "quantity",
  "discountAmount",
  "deliveryCharge",
]);

// Standard BIS karat marks and fineness numbers.
const PURITY_PATTERN = /\b(24|23|22|21|20|18|14|10|9|8)K\b/i;
const FINENESS_PATTERN = /\b(999|995|958|916|875|750|585|417|375)\b/;

// Indian registration plates after normalization: MH12AB1234, DL8CAF1234.
const PLATE_NORMALIZED = /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}$/;
const PLATE_TOKEN = /\b([A-Z]{2}\d{1,2}[A-Z]{1,3}\d{4})\b/;

/** Normalize an Indian RC plate: uppercase, strip separators. */
function normalizePlate(raw: string): string | null {
  const compact = raw.toUpperCase().replace(/[\s._-]+/g, "").replace(/[^A-Z0-9]/g, "");
  if (!PLATE_NORMALIZED.test(compact)) return null;
  return compact;
}

const DATE_HINT =
  /\d{1,2}[./-]\d{1,2}[./-]\d{2}|\d{4}[./-]\d{1,2}[./-]\d{1,2}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{2}|\b[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{2}/;

/** Parse warranty durations like "1 Year", "24 months", "2 yrs" to months. */
export function parseWarrantyMonthsFromText(raw: string): number | null {
  const text = raw.toLowerCase();
  const yr = /\b(\d{1,2})(?:\.\d+)?\s*(?:year|years|yr|yrs)\b/.exec(text);
  if (yr) {
    const years = Number(yr[1]);
    if (years > 0 && years <= 10) return Math.round(years * 12);
  }
  const mo = /\b(\d{1,3})\s*(?:month|months|mo|mos)\b/.exec(text);
  if (mo) {
    const months = Number(mo[1]);
    if (months > 0 && months <= 120) return months;
  }
  const bare = /^\s*(\d{1,3})\s*$/i.exec(raw.trim());
  if (bare) {
    const months = Number(bare[1]);
    if (months > 0 && months <= 120) return months;
  }
  return null;
}

function extractValueAfter(line: string, matchEnd: number): string {
  const rest = line
    .slice(matchEnd)
    .replace(/^[^A-Za-z0-9₹$]+/, "")
    .replace(/\s+$/, "")
    .trim();
  return rest;
}

/** Strip a duplicated leading label from a captured value (e.g. "Invoice No: X" captured after a title match). */
function stripLeadingLabel(value: string, rule: FieldRule): string {
  let v = value;
  const re = new RegExp(`^${rule.pattern.source}`, "i");
  for (let i = 0; i < 2; i++) {
    const m = re.exec(v);
    if (!m || !m[0]) break;
    const next = extractValueAfter(v, m[0].length);
    if (!next) break;
    v = next;
  }
  return v;
}

interface Candidate {
  value: string;
  line: string;
}

/** Normalize a captured value per field type; ok=false discards the candidate. */
function normalizeCandidate(
  rule: FieldRule,
  rawValue: string
): { value: string; ok: boolean } {
  let v = rawValue.trim();
  if (!v) return { value: "", ok: false };
  v = stripLeadingLabel(v, rule);
  if (!v) return { value: "", ok: false };

  if (NUMERIC_KEYS.has(rule.key)) {
    // Numeric fields must lead with a number (after currency stripping) —
    // otherwise the label matched something like a "TAX INVOICE" title.
    const cleaned = stripCurrency(v);
    if (!/^[+-]?\d/.test(cleaned)) return { value: "", ok: false };
    const amount = parseAmount(cleaned);
    if (amount === null) return { value: "", ok: false };
    return { value: String(amount), ok: true };
  }

  if (rule.key === "purchaseDate") {
    const date = parseDateToDate(v);
    if (date) return { value: isoDateOnly(date), ok: true };
    if (/\d/.test(v) && v.length <= 40) return { value: v, ok: true }; // date-ish, user corrects
    return { value: v, ok: false };
  }

  if (rule.key === "invoiceNumber") {
    if (/^(?:date|due|of\b|value|amount|total|period|invoice\b)/i.test(v)) return { value: v, ok: false };
    if (!/\d/.test(v)) return { value: v, ok: false };
  }

  if (rule.key === "orderId") {
    // Order ids must contain a digit and be reasonably long.
    if (!/\d/.test(v) || v.length < 5) return { value: v, ok: false };
    if (/^(?:date|total|status|value)\b/i.test(v)) return { value: v, ok: false };
    v = v.replace(/[.,;:]$/, "").trim();
    return { value: v, ok: v.length > 0 };
  }

  if (rule.key === "gstin") {
    // The captured value must contain a full 15-character GSTIN-shaped token.
    const match = /\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z])\b/i.exec(v);
    if (!match) return { value: v, ok: false };
    return { value: match[1].toUpperCase(), ok: true };
  }

  if (rule.key === "registrationNumber") {
    const plate = normalizePlate(v);
    if (plate) return { value: plate, ok: true };
    // Also accept a plate embedded in a longer value (e.g. "MH 12 AB 1234 (RC)").
    const token = PLATE_TOKEN.exec(v.toUpperCase().replace(/[\s._-]+/g, ""));
    if (token) return { value: token[1], ok: true };
    return { value: v, ok: false };
  }

  if (rule.key === "engineNumber") {
    const compact = v.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (/^[A-Z0-9]{4,15}$/.test(compact) && /\d/.test(compact)) {
      return { value: compact, ok: true };
    }
    return { value: v, ok: false };
  }

  if (rule.key === "purity") {
    const karat = PURITY_PATTERN.exec(v);
    if (karat) return { value: `${karat[1]}K`, ok: true };
    const fineness = FINENESS_PATTERN.exec(v);
    if (fineness) return { value: fineness[1], ok: true };
    return { value: v, ok: false };
  }

  if (rule.key === "expiryDate") {
    const date = parseDateToDate(v);
    if (date) return { value: isoDateOnly(date), ok: true };
    if (/\d/.test(v) && v.length <= 40) return { value: v, ok: true }; // date-ish, user corrects
    return { value: v, ok: false };
  }

  if (rule.key === "quantity") {
    const amount = parseAmount(v);
    if (amount === null || amount <= 0 || amount > 100000) return { value: v, ok: false };
    return { value: String(Math.round(amount)), ok: true };
  }

  if (rule.key === "discountAmount" || rule.key === "deliveryCharge") {
    const amount = parseAmount(v);
    if (amount === null || amount < 0 || amount > 10000000) return { value: v, ok: false };
    return { value: String(amount), ok: true };
  }

  if (rule.key === "paymentMode") {
    const m = /\b(upi|cash|card|credit\s*card|debit\s*card|net\s*banking|wallet|emi|pay\s*later|google\s*pay|phonepe|paytm|cod|cash\s*on\s*delivery)\b/i.exec(v);
    if (m) {
      const label = m[1].replace(/\s+/g, " ").toUpperCase();
      return { value: label, ok: true };
    }
    return { value: v, ok: false };
  }

  if (rule.key === "sellerPhone") {
    const digits = v.replace(/[^0-9]/g, "");
    if (digits.length >= 10 && digits.length <= 13) return { value: digits, ok: true };
    return { value: v, ok: false };
  }

  if (rule.key === "hsnSac") {
    const m = /\b(\d{4}|\d{6}|\d{8})\b/.exec(v);
    if (m) return { value: m[1], ok: true };
    return { value: v, ok: false };
  }

  if (rule.key === "ean") {
    const digits = v.replace(/[^0-9]/g, "");
    if (digits.length === 8 || digits.length === 12 || digits.length === 13) {
      return { value: digits, ok: true };
    }
    return { value: v, ok: false };
  }

  if (rule.key === "fssai") {
    // Indian FSSAI license: 14 digits, sometimes shown as XXXXXXXXXXXXXXXX or with spaces.
    const digits = v.replace(/[^0-9]/g, "");
    if (/^\d{14}$/.test(digits)) return { value: digits, ok: true };
    const regForm = /^\d{2}\.?\d{5}\s?\d{5}\s?\d{5}$/.test(v.trim());
    if (regForm) return { value: digits, ok: true };
    return { value: v, ok: false };
  }

  if (rule.key === "batchNumber") {
    const compact = v.replace(/[\s,;:]+$/g, "").trim();
    if (compact.length >= 3 && compact.length <= 20 && /[A-Za-z0-9]/.test(compact)) {
      return { value: compact, ok: true };
    }
    return { value: v, ok: false };
  }

  if (rule.key === "warrantyOnInvoice") {
    const months = parseWarrantyMonthsFromText(v);
    if (months !== null) return { value: String(months), ok: true };
    return { value: v, ok: false };
  }

  // Trim trailing separators/price fragments on text fields.
  v = v.replace(/\s*[:;,-]+$/g, "").trim();
  return { value: v, ok: v.length > 0 };
}

function isoDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function findCandidates(lines: string[], rule: FieldRule): Candidate[] {
  const found: Candidate[] = [];
  for (const line of lines) {
    if (!line) continue;
    const re = new RegExp(rule.pattern.source, "gi");
    let match: RegExpExecArray | null;
    while ((match = re.exec(line)) !== null) {
      if (re.lastIndex === match.index) re.lastIndex++;
      let value = extractValueAfter(line, match.index + match[0].length);
      if (rule.key === "purchaseDate" && /^of\s+(?:purchase|sale)\b/i.test(value)) {
        // "Date of purchase: <date>" — re-anchor after the phrase.
        const dateMatch = DATE_HINT.exec(value);
        if (dateMatch) {
          value = dateMatch[0];
        } else {
          continue;
        }
      }
      const normalized = normalizeCandidate(rule, value);
      if (normalized.ok) {
        found.push({ value: normalized.value, line });
      }
    }
  }
  return found;
}

/**
 * Second pass — label-only lines. Many invoices print a label on its own
 * line ("Invoice Number:") with the value on the NEXT line. When the
 * same-line pass found nothing, a bare label followed by a plausible value
 * line is accepted.
 */
function findCandidatesNextLine(lines: string[], rule: FieldRule): Candidate[] {
  const found: Candidate[] = [];
  // "Date of Purchase" / "Date of Sale" — label phrase with a trailing qualifier.
  const labelRe = new RegExp(
    `^\\s*${rule.pattern.source}(?:\\s*of\\s+(?:purchase|sale|issue))?\\s*$`,
    "i"
  );
  for (let i = 0; i < lines.length - 1; i++) {
    const line = lines[i];
    if (!line) continue;
    const m = labelRe.exec(line);
    if (!m) continue;
    const next = lines[i + 1]?.trim() ?? "";
    if (!next || next.length > 90) continue;
    // The next line must not itself be another label line.
    if (labelRe.test(next)) continue;
    const normalized = normalizeCandidate(rule, next);
    if (normalized.ok) {
      found.push({ value: normalized.value, line: `${line} | ${next}` });
    }
  }
  return found;
}

function pickCandidate(
  candidates: Candidate[],
  rule: FieldRule
): Candidate | null {
  if (candidates.length === 0) return null;
  if (rule.key === "total") {
    const grand = candidates.find((c) => /grand\s*total/i.test(c.line));
    return grand ?? candidates[candidates.length - 1];
  }
  if (rule.key === "purchaseDate") {
    const dated = candidates.find((c) => parseDateToDate(c.value) !== null);
    return dated ?? candidates[0];
  }
  if (rule.key === "sellerName") {
    // Prefer an explicit "Sold By" / "Issued By" line over generic seller mentions.
    const soldBy = candidates.find((c) => /sold\s*by|issued\s*by/i.test(c.line));
    return soldBy ?? candidates[0];
  }
  if (rule.key === "orderId") {
    // Prefer candidates that look like a real order id (alphanumeric/dashes).
    const strong = candidates.find((c) => /^[A-Z0-9][A-Z0-9\-]{4,19}$/i.test(c.value));
    return strong ?? candidates[0];
  }
  if (rule.key === "weightGrams") {
    // Prefer a plausible jewellery weight (0 g – 10 kg).
    const plausible = candidates.find((c) => {
      const amount = parseAmount(c.value);
      return amount !== null && amount > 0 && amount < 10000;
    });
    return plausible ?? candidates[candidates.length - 1];
  }
  if (NUMERIC_KEYS.has(rule.key)) {
    // Amounts are usually stated near the bottom of an invoice.
    return candidates[candidates.length - 1];
  }
  return candidates[0];
}

export function identifyFields(
  text: string,
  source: "ocr" | "pdf-text",
  ocrConfidence: number | null,
  retailer?: RetailerDetection | null
): ExtractedField[] {
  const lines = text.split(/\r?\n/);
  const baseConfidence =
    source === "pdf-text" ? 0.97 : Math.min(1, Math.max(0, ocrConfidence ?? 0));

  return FIELD_RULES.map((rule) => {
    let candidate = pickCandidate(findCandidates(lines, rule), rule);

    // Second pass: label on one line, value on the next (common on
    // Flipkart/Zepto/Blinkit-style bills with stacked label/value rows).
    if (!candidate) {
      candidate = pickCandidate(findCandidatesNextLine(lines, rule), rule);
    }

    // Fallback passes for category-specific identifiers:
    // - GSTIN is often printed standalone (under the seller address block).
    // - Order ids for Amazon/Flipkart have distinctive shapes without labels.
    // - Registration plates are printed standalone on RC-style documents.
    // - Chassis/VIN may appear without a label on dealer invoices.
    if (!candidate && rule.key === "gstin") {
      const token = findGstinInText(text);
      if (token) candidate = { value: token, line: token };
    }
    if (!candidate && rule.key === "orderId") {
      const token = extractAnyOrderId(text);
      if (token) candidate = { value: token, line: token };
    }
    if (!candidate && rule.key === "registrationNumber") {
      const token = PLATE_TOKEN.exec(text.toUpperCase());
      if (token) candidate = { value: token[1], line: token[1] };
    }
    if (!candidate && rule.key === "serialNumber") {
      const compactText = text.toUpperCase().replace(/[\s_-]+/g, "");
      const token = /\b([A-HJ-NPR-Z0-9]{17})\b/.exec(compactText);
      if (token && /^[A-Z]/.test(token[1])) candidate = { value: token[1], line: token[1] };
    }
    // Warranty phrased inline anywhere: "1 Year Warranty", "6 months warranty".
    if (!candidate && rule.key === "warrantyOnInvoice") {
      const m = /\b(\d{1,2})\s*(?:year|yr|years|month|months|mo)\s*(?:manufacturer\s*)?warranty\b/i.exec(
        text
      );
      if (m) {
        const months = parseWarrantyMonthsFromText(m[0]);
        if (months !== null) candidate = { value: String(months), line: m[0] };
      }
    }
    // Retailer-aware bonus: if a retailer was detected and its order-id
    // format matches a standalone token, prefer that token.
    if (rule.key === "orderId" && retailer?.profile?.orderId) {
      const token = extractAnyOrderId(text);
      if (token && retailer.profile.orderId.pattern.test(token)) {
        candidate = { value: token, line: token };
      }
    }

    if (!candidate) {
      return {
        key: rule.key,
        label: rule.label,
        value: "",
        confidence: 0,
        source,
      } satisfies ExtractedField;
    }
    const numericOk = rule.numeric
      ? parseAmount(candidate.value) !== null
      : true;
    const factor = rule.numeric && numericOk ? 1 : 0.85;
    const confidence = source === "pdf-text" ? 0.97 : baseConfidence * factor;
    return {
      key: rule.key,
      label: rule.label,
      value: candidate.value,
      confidence: Math.round(confidence * 1000) / 1000,
      source,
    } satisfies ExtractedField;
  });
}

// ---------------------------------------------------------------------------
// OCR + PDF text extraction backends
// ---------------------------------------------------------------------------

export async function ocrImage(
  buffer: Buffer
): Promise<{ text: string; confidence: number | null }> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, { langPath: process.cwd() });
  try {
    const { data } = await worker.recognize(buffer);
    const confidence =
      typeof data.confidence === "number" && data.confidence >= 0
        ? Math.min(1, data.confidence / 100)
        : null;
    return { text: data.text ?? "", confidence };
  } finally {
    await worker.terminate();
  }
}

/** Sharp preprocessing: grayscale, normalize, min width 1500, median denoise. */
export async function preprocessImage(
  buffer: Buffer
): Promise<{ buffer: Buffer; detail: string }> {
  const meta = await sharp(buffer).metadata();
  const width = meta.width ?? 0;
  let pipeline = sharp(buffer).grayscale().normalize();
  let detail = "grayscale + normalize";
  if (width > 0 && width < 1500) {
    pipeline = pipeline.resize({ width: 1500 });
    detail += `, upscaled ${width}px to 1500px`;
  } else {
    detail += `, kept ${width}px width`;
  }
  pipeline = pipeline.median(1);
  detail += ", median denoise";
  const processed = await pipeline.png().toBuffer();
  return { buffer: processed, detail };
}

interface PdfTextItem {
  str: string;
  transform: number[];
}

interface PdfPageProxy {
  getTextContent(): Promise<{ items: unknown[] }>;
}

interface PdfDocumentProxy {
  numPages: number;
  getPage(pageNumber: number): Promise<PdfPageProxy>;
}

interface PdfJsModule {
  getDocument(options: {
    data: Uint8Array;
    standardFontDataUrl: string;
    isEvalSupported: boolean;
    useSystemFonts: boolean;
  }): { promise: Promise<PdfDocumentProxy>; destroy(): Promise<void> };
}

/** Extract text from a PDF text layer, grouped into visual lines. */
export async function extractPdfText(buffer: Buffer): Promise<string> {
  const pdfjs = (await import(
    "pdfjs-dist/legacy/build/pdf.mjs"
  )) as unknown as PdfJsModule;
  const fontDir = path.join(
    process.cwd(),
    "node_modules",
    "pdfjs-dist",
    "standard_fonts"
  );
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    standardFontDataUrl: pathToFileURL(fontDir).href.replace(/\/?$/, "/"),
    isEvalSupported: false,
    useSystemFonts: false,
  });
  const doc = await loadingTask.promise;
  try {
    const pageTexts: string[] = [];
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();

      // Collect positioned items, then cluster them into visual lines by
      // baseline proximity. Fixed 2px bucket rounding splits real lines whose
      // baselines straddle a bucket edge; tolerance clustering never does.
      const items: { x: number; y: number; str: string }[] = [];
      for (const rawItem of content.items) {
        const item = rawItem as PdfTextItem;
        if (typeof item.str !== "string" || !item.str.trim()) continue;
        const transform = Array.isArray(item.transform) ? item.transform : null;
        if (!transform || transform.length < 6) continue;
        items.push({ x: transform[4], y: transform[5], str: item.str });
      }

      const LINE_TOLERANCE = 3.2; // pts — baselines within this distance share a line
      items.sort((a, b) => b.y - a.y || a.x - b.x); // top-to-bottom, left-to-right
      const rows: { y: number; parts: { x: number; str: string }[] }[] = [];
      for (const item of items) {
        const row = rows.length > 0 ? rows[rows.length - 1] : null;
        if (row && Math.abs(row.y - item.y) <= LINE_TOLERANCE) {
          row.parts.push({ x: item.x, str: item.str });
        } else {
          rows.push({ y: item.y, parts: [{ x: item.x, str: item.str }] });
        }
      }

      const lines = rows.map((row) =>
        row.parts
          .sort((a, b) => a.x - b.x)
          .map((part) => part.str.trim())
          .filter(Boolean)
          .join(" ")
          .replace(/\s+/g, " ")
          .trim()
      );
      pageTexts.push(lines.filter(Boolean).join("\n"));
    }
    return pageTexts.join("\n");
  } finally {
    await loadingTask.destroy();
  }
}
