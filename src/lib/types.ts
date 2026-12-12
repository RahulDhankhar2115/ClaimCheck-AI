// ClaimCheck AI — shared API contracts used by frontend and backend.
// SINGLE SOURCE OF TRUTH: backend must return exactly these shapes.

export type VerificationStatus = "verified" | "flagged" | "manual_review";
export type WarrantyStatus = "active" | "expired" | "not_started" | "unknown";
export type Eligibility = "eligible" | "not_eligible" | "pending";

// ---------------------------------------------------------------------------
// Multi-category claim verification
//
// ClaimCheck verifies claims for ANY item with a paper trail — not just phones.
// Every category carries its own identifier profile: what the serial field is
// called (IMEI / Chassis VIN / BIS Hallmark HUID / serial), what the model
// field is called, and which document proves ownership.
// ---------------------------------------------------------------------------

export type ProductCategory =
  | "smartphones"
  | "laptops"
  | "televisions"
  | "appliances"
  | "electronics"
  | "vehicles"
  | "jewellery"
  | "watches"
  | "furniture"
  | "sports"
  | "medical"
  | "power"
  | "agricultural"
  | "industrial"
  | "apparel"
  | "toys"
  | "musical"
  | "eyewear"
  | "groceries"
  | "food"
  | "other";

export type WarrantyType = "standard" | "extended";
export type FieldSource = "ocr" | "pdf-text" | "ai" | "user";

export interface CategoryProfile {
  value: ProductCategory;
  /** Human-readable category name. */
  label: string;
  /** Select grouping (electronics, vehicles, home, valuables, equipment, lifestyle). */
  group: string;
  /** What the primary identifier field is called for this category. */
  identifierLabel: string;
  /** What the model/variant field is called for this category. */
  modelLabel: string;
  /** The document that proves the purchase for this category. */
  documentLabel: string;
  /** Typical warranty duration in months. */
  defaultWarrantyMonths: number;
  /** Short description of what gets verified. */
  blurb: string;
  /** Deterministic identifier format the engine can validate. */
  identifierFormat: "imei" | "vin" | "huid" | "registration-plate" | "generic";
}

export const CATEGORY_META: Record<ProductCategory, CategoryProfile> = {
  smartphones: {
    value: "smartphones",
    label: "Smartphones & Tablets",
    group: "Electronics",
    identifierLabel: "IMEI / Serial",
    modelLabel: "Model Number",
    documentLabel: "e-commerce or store tax invoice",
    defaultWarrantyMonths: 12,
    blurb: "Phones, tablets — IMEI validated with the Luhn checksum.",
    identifierFormat: "imei",
  },
  laptops: {
    value: "laptops",
    label: "Laptops & Computers",
    group: "Electronics",
    identifierLabel: "Serial Number",
    modelLabel: "Model Number",
    documentLabel: "e-commerce or store tax invoice",
    defaultWarrantyMonths: 12,
    blurb: "Laptops, desktops, monitors and peripherals.",
    identifierFormat: "generic",
  },
  televisions: {
    value: "televisions",
    label: "Televisions & Displays",
    group: "Electronics",
    identifierLabel: "Serial Number",
    modelLabel: "Model Number",
    documentLabel: "e-commerce or store tax invoice",
    defaultWarrantyMonths: 12,
    blurb: "TVs, projectors and large displays.",
    identifierFormat: "generic",
  },
  appliances: {
    value: "appliances",
    label: "Home Appliances",
    group: "Electronics",
    identifierLabel: "Serial Number",
    modelLabel: "Model Number",
    documentLabel: "e-commerce or store tax invoice",
    defaultWarrantyMonths: 24,
    blurb: "Fridges, washing machines, ACs, microwaves.",
    identifierFormat: "generic",
  },
  electronics: {
    value: "electronics",
    label: "Electronics & Gadgets",
    group: "Electronics",
    identifierLabel: "Serial Number",
    modelLabel: "Model Number",
    documentLabel: "e-commerce or store tax invoice",
    defaultWarrantyMonths: 12,
    blurb: "Cameras, audio, wearables and other gadgets.",
    identifierFormat: "generic",
  },
  vehicles: {
    value: "vehicles",
    label: "Vehicles — Cars & Bikes",
    group: "Vehicles & Auto",
    identifierLabel: "Chassis Number (VIN)",
    modelLabel: "Variant / Trim",
    documentLabel: "dealer sale invoice, RC or insurance policy",
    defaultWarrantyMonths: 36,
    blurb: "Cars, bikes, commercial — VIN format, engine no. and registration plate verified.",
    identifierFormat: "vin",
  },
  jewellery: {
    value: "jewellery",
    label: "Jewellery & Gold",
    group: "Valuables",
    identifierLabel: "BIS Hallmark ID (HUID)",
    modelLabel: "Article / Design Code",
    documentLabel: "jewellery tax invoice with hallmark details",
    defaultWarrantyMonths: 24,
    blurb: "Gold, silver, diamonds — HUID code, purity karat and weight cross-checked.",
    identifierFormat: "huid",
  },
  watches: {
    value: "watches",
    label: "Watches",
    group: "Valuables",
    identifierLabel: "Case / Serial Number",
    modelLabel: "Reference Number",
    documentLabel: "authorised dealer warranty card or invoice",
    defaultWarrantyMonths: 24,
    blurb: "Luxury and everyday watches with reference numbers.",
    identifierFormat: "generic",
  },
  furniture: {
    value: "furniture",
    label: "Furniture & Furnishings",
    group: "Home & Living",
    identifierLabel: "Article Code",
    modelLabel: "Model / Range",
    documentLabel: "retailer sale invoice",
    defaultWarrantyMonths: 12,
    blurb: "Beds, wardrobes, sofas, modular kitchens.",
    identifierFormat: "generic",
  },
  sports: {
    value: "sports",
    label: "Sports & Fitness",
    group: "Lifestyle",
    identifierLabel: "Serial Number",
    modelLabel: "Model Number",
    documentLabel: "store or online invoice",
    defaultWarrantyMonths: 12,
    blurb: "Treadmills, cycles, rackets and fitness gear.",
    identifierFormat: "generic",
  },
  medical: {
    value: "medical",
    label: "Health & Medical Devices",
    group: "Equipment",
    identifierLabel: "Serial Number",
    modelLabel: "Model Number",
    documentLabel: "purchase invoice or warranty card",
    defaultWarrantyMonths: 24,
    blurb: "BP monitors, nebulizers, thermometers, hearing aids.",
    identifierFormat: "generic",
  },
  power: {
    value: "power",
    label: "Power, Solar & Electrical",
    group: "Equipment",
    identifierLabel: "Serial Number",
    modelLabel: "Model Number",
    documentLabel: "dealer invoice or warranty card",
    defaultWarrantyMonths: 36,
    blurb: "Inverters, batteries, solar panels, UPS systems.",
    identifierFormat: "generic",
  },
  agricultural: {
    value: "agricultural",
    label: "Agricultural Equipment",
    group: "Equipment",
    identifierLabel: "Serial / Chassis Number",
    modelLabel: "Model Number",
    documentLabel: "dealer invoice or subsidy document",
    defaultWarrantyMonths: 24,
    blurb: "Pumps, tractors, harvesters, sprayers.",
    identifierFormat: "generic",
  },
  industrial: {
    value: "industrial",
    label: "Industrial Machinery & Tools",
    group: "Equipment",
    identifierLabel: "Serial Number",
    modelLabel: "Model Number",
    documentLabel: "purchase invoice or warranty card",
    defaultWarrantyMonths: 12,
    blurb: "Power tools, generators, CNC and heavy machines.",
    identifierFormat: "generic",
  },
  apparel: {
    value: "apparel",
    label: "Apparel & Footwear",
    group: "Lifestyle",
    identifierLabel: "Article / SKU Code",
    modelLabel: "Style Number",
    documentLabel: "retailer sale invoice",
    defaultWarrantyMonths: 6,
    blurb: "Clothing, shoes and bags with quality guarantees.",
    identifierFormat: "generic",
  },
  toys: {
    value: "toys",
    label: "Kids & Toys",
    group: "Lifestyle",
    identifierLabel: "Article Number",
    modelLabel: "Model Number",
    documentLabel: "retailer sale invoice",
    defaultWarrantyMonths: 6,
    blurb: "Toys, baby gear and kids' products.",
    identifierFormat: "generic",
  },
  musical: {
    value: "musical",
    label: "Musical Instruments",
    group: "Lifestyle",
    identifierLabel: "Serial Number",
    modelLabel: "Model Number",
    documentLabel: "store invoice or warranty card",
    defaultWarrantyMonths: 12,
    blurb: "Guitars, keyboards, harmoniums and studio gear.",
    identifierFormat: "generic",
  },
  eyewear: {
    value: "eyewear",
    label: "Eyewear & Optics",
    group: "Lifestyle",
    identifierLabel: "Serial Number",
    modelLabel: "Model Number",
    documentLabel: "optician invoice",
    defaultWarrantyMonths: 12,
    blurb: "Spectacles, sunglasses, lenses.",
    identifierFormat: "generic",
  },
  groceries: {
    value: "groceries",
    label: "Groceries & Daily Essentials",
    group: "Grocery & Food",
    identifierLabel: "Batch / Barcode (optional)",
    modelLabel: "Pack / Item size",
    documentLabel: "supermarket or quick-commerce bill",
    defaultWarrantyMonths: 1,
    blurb: "Facewash, packaged foods, household items — batch, expiry and MRP checks.",
    identifierFormat: "generic",
  },
  food: {
    value: "food",
    label: "Food & Beverage",
    group: "Grocery & Food",
    identifierLabel: "Order / Bill reference",
    modelLabel: "Item details",
    documentLabel: "restaurant or food-app invoice",
    defaultWarrantyMonths: 1,
    blurb: "Restaurant orders and food delivery receipts.",
    identifierFormat: "generic",
  },
  other: {
    value: "other",
    label: "Other",
    group: "Other",
    identifierLabel: "Serial Number",
    modelLabel: "Model Number",
    documentLabel: "any purchase document",
    defaultWarrantyMonths: 12,
    blurb: "Anything with a paper trail — verify it here.",
    identifierFormat: "generic",
  },
};

export const PRODUCT_CATEGORIES: { value: ProductCategory; label: string }[] = (
  Object.values(CATEGORY_META) as CategoryProfile[]
).map((profile) => ({ value: profile.value, label: profile.label }));

/** Ordered grouping used by selects and landing-page grids. */
export const CATEGORY_GROUPS: { group: string; items: CategoryProfile[] }[] = [
  { group: "Electronics", items: [] },
  { group: "Vehicles & Auto", items: [] },
  { group: "Valuables", items: [] },
  { group: "Home & Living", items: [] },
  { group: "Equipment", items: [] },
  { group: "Lifestyle", items: [] },
  { group: "Grocery & Food", items: [] },
  { group: "Other", items: [] },
].map((slot) => ({
  group: slot.group,
  items: (Object.values(CATEGORY_META) as CategoryProfile[]).filter(
    (profile) => profile.group === slot.group
  ),
}));

/** Safe lookup — unknown categories (old rows) fall back to "other". */
export function categoryProfile(value: string | null | undefined): CategoryProfile {
  if (value && value in CATEGORY_META) {
    return CATEGORY_META[value as ProductCategory];
  }
  return CATEGORY_META.other;
}

/** Label for the primary identifier of a category (e.g. "Chassis Number (VIN)"). */
export function identifierLabelFor(value: string | null | undefined): string {
  return categoryProfile(value).identifierLabel;
}

export function categoryLabel(value: string | null | undefined): string {
  return categoryProfile(value).label;
}

// ---------- Extraction (upload) ----------

export interface ExtractedField {
  key: ExtractFieldKey;
  label: string;
  value: string;
  confidence: number; // 0..1
  source: FieldSource;
}

export type ExtractFieldKey =
  | "invoiceNumber"
  | "purchaseDate"
  | "sellerName"
  | "customerName"
  | "productName"
  | "brand"
  | "modelNumber"
  | "serialNumber"
  | "price"
  | "taxAmount"
  | "total"
  | "orderId"
  | "gstin"
  | "registrationNumber"
  | "engineNumber"
  | "purity"
  | "weightGrams"
  // Extended invoice intelligence (ultra-advanced extraction)
  | "quantity"
  | "discountAmount"
  | "deliveryCharge"
  | "paymentMode"
  | "sellerPhone"
  | "hsnSac"
  | "ean"
  | "fssai"
  | "batchNumber"
  | "expiryDate"
  | "warrantyOnInvoice";

export interface PipelineStage {
  stage: string; // e.g. "Document loaded", "Image preprocessing", "OCR extraction"
  status: "ok" | "skipped" | "failed";
  detail: string;
  ms: number;
}

/** Detected e-commerce platform on the invoice (Amazon, Flipkart, Zepto…). */
export interface RetailerInfo {
  id: string;
  name: string;
  kind: string;
  confidence: number; // 0..1
  signals: string[]; // matched evidence labels
}

export interface UploadResult {
  documentId: string;
  fileName: string;
  fileType: "pdf" | "jpg" | "png";
  sizeBytes: number;
  extractionMode: "local" | "ai-assisted";
  ocrConfidence: number | null; // overall 0..1, null when no OCR words
  fields: ExtractedField[];
  rawTextPreview: string;
  pipeline: PipelineStage[];
  warnings: string[];
  retailer: RetailerInfo | null; // null when no known platform matched
}

// ---------- Verification ----------

export type CheckResultValue = "pass" | "mismatch" | "missing" | "warning";

export interface CheckResult {
  id: string;
  name: string;
  category: "consistency" | "completeness" | "integrity" | "duplicate" | "quality";
  expected?: string;
  extracted?: string;
  result: CheckResultValue;
  confidence?: number; // 0..1 where applicable
  explanation: string;
  severity: "high" | "medium" | "low";
}

export interface WarrantyAnalysis {
  status: WarrantyStatus;
  eligibility: Eligibility;
  startDate: string | null; // ISO
  endDate: string | null; // ISO
  daysRemaining: number | null;
  durationMonths: number | null;
  warrantyType: WarrantyType | string;
}

export interface VerificationReport {
  id: string;
  createdAt: string; // ISO
  overallStatus: VerificationStatus;
  summary: string;
  warranty: WarrantyAnalysis;
  counts: { matched: number; mismatched: number; missing: number; warnings: number };
  ocrConfidence: number | null;
  checks: CheckResult[];
  recommendedAction: string;
  invoice: InvoiceFields | null;
  product: ProductFields | null;
  productId?: string | null;
  isDemo: boolean;
}

export interface InvoiceFields {
  invoiceNumber?: string | null;
  purchaseDate?: string | null; // ISO or partial
  sellerName?: string | null;
  customerName?: string | null;
  productName?: string | null;
  brand?: string | null;
  modelNumber?: string | null;
  serialNumber?: string | null;
  price?: number | null;
  taxAmount?: number | null;
  total?: number | null;
  orderId?: string | null;
  gstin?: string | null;
  retailer?: string | null; // retailer id
  retailerName?: string | null;
  // Category-specific identifiers (vehicles / jewellery)
  registrationNumber?: string | null;
  engineNumber?: string | null;
  purity?: string | null;
  weightGrams?: number | null;
  // Extended invoice intelligence (ultra-advanced extraction)
  quantity?: number | null;
  discountAmount?: number | null;
  deliveryCharge?: number | null;
  paymentMode?: string | null;
  sellerPhone?: string | null;
  hsnSac?: string | null;
  ean?: string | null;
  fssai?: string | null;
  batchNumber?: string | null;
  expiryDate?: string | null; // ISO or partial
  warrantyOnInvoice?: string | null; // months, e.g. "12"
}

export interface ProductFields {
  name?: string | null;
  brand?: string | null;
  category?: ProductCategory | string | null;
  modelNumber?: string | null;
  serialNumber?: string | null;
  purchaseDate?: string | null;
  warrantyMonths?: number | null;
  warrantyType?: WarrantyType | string | null;
  description?: string | null;
  // Category-specific identifiers (vehicles / jewellery)
  registrationNumber?: string | null;
  engineNumber?: string | null;
  purity?: string | null;
  weightGrams?: number | null;
}

export interface AnalyzePayload {
  uploadId?: string | null; // documentId from upload step (optional for manual entry)
  aiAssist?: boolean;
  invoice: InvoiceFields; // user-corrected extracted fields
  product: ProductFields;
  notes?: string;
}

// ---------- Persistence / list views ----------

export interface ProductDTO {
  id: string;
  name: string;
  brand: string;
  category: string;
  modelNumber?: string | null;
  serialNumber?: string | null;
  description?: string | null;
  warrantyMonths: number;
  warrantyType: string;
  purchaseDate?: string | null;
  productImage?: string | null;
  registrationNumber?: string | null;
  engineNumber?: string | null;
  purity?: string | null;
  weightGrams?: number | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WarrantyDTO {
  id: string;
  productId: string;
  productName: string;
  brand: string;
  startDate: string;
  endDate: string;
  durationMonths: number;
  warrantyType: string;
  status: string; // active | expired | upcoming (recomputed on read)
  daysRemaining: number;
  isDemo: boolean;
}

export interface HistoryRow {
  id: string;
  createdAt: string;
  overallStatus: VerificationStatus;
  warrantyStatus: WarrantyStatus;
  warrantyEligibility: Eligibility;
  ocrConfidence: number | null;
  matchedCount: number;
  mismatchedCount: number;
  missingCount: number;
  productName?: string | null;
  brand?: string | null;
  category?: string | null;
  invoiceNumber?: string | null;
  retailer?: string | null; // retailer id detected on the invoice
  isDemo: boolean;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface DashboardSummary {
  totalVerifications: number;
  verified: number;
  flagged: number;
  manualReview: number;
  successRate: number; // 0..1
  activeWarranties: number;
  expiringSoon: number; // within 30 days
  expiredWarranties: number;
  totalProducts: number;
  avgOcrConfidence: number | null;
  recent: HistoryRow[];
  statusDistribution: { name: string; value: number; key: string }[];
  monthlyTrend: { month: string; verified: number; flagged: number; manual: number; total: number }[];
  categoryStats: { category: string; count: number }[];
  isEmpty: boolean;
  hasDemoData: boolean;
}

export interface AnalyticsData {
  successRate: number;
  flaggedRate: number;
  manualReviewRate: number;
  total: number;
  warrantyDistribution: { name: string; value: number; key: string }[];
  categoryDistribution: { name: string; value: number }[];
  monthlyVolume: { month: string; total: number; verified: number; flagged: number; manual: number }[];
  commonInconsistencies: { check: string; count: number }[];
  ocrQuality: { excellent: number; good: number; fair: number; poor: number; none: number };
  dateRange: { from: string | null; to: string | null };
  isEmpty: boolean;
}

export interface NotificationDTO {
  id: string;
  title: string;
  message: string;
  type: "info" | "warning" | "success" | "error";
  category: string;
  read: boolean;
  createdAt: string;
}

export interface AppSettings {
  profile: { name: string; email: string };
  theme: "dark" | "light" | "system";
  notifications: {
    expiryAlerts: boolean;
    expiryThresholdDays: number;
    verificationResults: boolean;
  };
  ai: { enableAiAssist: boolean; consentGiven: boolean };
  warrantyDefaults: { months: number; type: WarrantyType };
  data: { retentionDays: number };
}

/** Public retailer registry entry (supported platforms page). */
export interface RetailerDTO {
  id: string;
  name: string;
  kind: string;
  orderIdFormat: string | null;
  orderIdExample: string | null;
  invoiceNumberFormat: string | null;
  notes: string;
}

export interface DemoSeedResult {
  created: {
    products: number;
    invoices: number;
    verifications: number;
    warranties: number;
    notifications: number;
  };
  scenarios: { id: string; label: string; expected: VerificationStatus }[];
}

/* ------------------------------------------------------------------ */
/* Authentication & security DTOs                                      */
/* ------------------------------------------------------------------ */

export interface UserDTO {
  id: string;
  email: string;
  name: string;
  role: string;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface SessionDTO {
  id: string;
  browser: string;
  os: string;
  ip: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  current: boolean;
}

export interface SecurityEventDTO {
  id: string;
  type: string;
  ip: string;
  createdAt: string;
  details: Record<string, unknown>;
}

export interface SessionStateDTO {
  authenticated: boolean;
  setupRequired: boolean;
  user?: UserDTO;
}

/* ------------------------------------------------------------------ */
/* Account control center DTOs                                         */
/* ------------------------------------------------------------------ */

/** GET /api/account/summary — account identity + live workspace stats. */
export interface AccountSummaryDTO {
  account: {
    id: string;
    email: string;
    name: string;
    role: string; // "owner" | "user"
    createdAt: string; // ISO
    lastLoginAt: string | null; // ISO
  };
  workspace: {
    products: number;
    invoices: number;
    verifications: number;
    warranties: number;
    notifications: number;
    unreadNotifications: number;
    documentBytes: number; // total invoice file bytes
    activeSessions: number;
  };
}
