// ClaimCheck AI — demo data seeding and reset.
// Scenarios run through the REAL upload pipeline and verification engine,
// using invoice documents that mimic the REAL layouts of Amazon, Flipkart,
// Zepto, Blinkit and Croma tax invoices (sample data, valid GSTIN checksums).

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import sharp from "sharp";
import { db } from "@/lib/db";
import { logAudit } from "@/lib/server/audit";
import { makeDemoGstin } from "@/lib/server/retailers";
import { toIso } from "@/lib/server/serialize";
import { deleteStoredFile } from "@/lib/server/storage";
import { HttpError } from "@/lib/server/errors";
import { processUpload } from "@/lib/server/upload-pipeline";
import { runVerification } from "@/lib/server/verification-service";
import { createNotification } from "@/lib/server/notifications";
import { computeWarranty } from "@/lib/server/warranty";
import type {
  DemoSeedResult,
  ExtractedField,
  VerificationStatus,
} from "@/lib/types";

const DAY_MS = 86_400_000;

const daysAgo = (days: number): Date =>
  new Date(Date.now() - days * DAY_MS);

// ---------------------------------------------------------------------------
// Platform invoice document builders
// ---------------------------------------------------------------------------

/** Which platform layout the generated invoice mimics. */
type PlatformId = "amazon" | "flipkart" | "zepto" | "blinkit" | "croma" | "dealer";

interface InvoiceSpec {
  platform: PlatformId;
  /** Printed platform header (top of the document). */
  header: string;
  sellerEntity: string;
  sellerAddress: string;
  gstin: string; // demo GSTIN with valid checksum
  invoiceNumber: string;
  orderId: string | null; // platform order id (null for offline dealer invoices)
  orderLabel: "Order ID" | "Order Number";
  invoiceDate: Date;
  customer: string;
  product: string;
  brand: string;
  modelNumber: string;
  serialNumber: string | null;
  price: number;
  gstRate: number; // 18 / 28 — real GST slabs
  totalLabel: string;
  warrantyMonths: number;
  // Vehicles — RC identifiers printed on the dealer invoice.
  registrationNumber?: string;
  engineNumber?: string;
  // Jewellery — hallmark details printed on the bill.
  purity?: string;
  weightGrams?: number;
}

function formatDmy(date: Date): string {
  const d = String(date.getUTCDate()).padStart(2, "0");
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${d}/${m}/${date.getUTCFullYear()}`;
}

function formatMoney(value: number): string {
  return value.toFixed(2);
}

function invoiceLines(spec: InvoiceSpec): string[] {
  const tax = Math.round(spec.price * (spec.gstRate / 100) * 100) / 100;
  const total = Math.round((spec.price + tax) * 100) / 100;
  const isAmazon = spec.platform === "amazon";
  const lines: string[] = [
    `Sold By: ${spec.sellerEntity}`,
    spec.sellerAddress,
    `GST Registration Number: ${spec.gstin}`,
    isAmazon
      ? `Invoice Number : # ${spec.invoiceNumber}`
      : `Invoice Number: ${spec.invoiceNumber}`,
    `Invoice Date: ${formatDmy(spec.invoiceDate)}`,
  ];
  if (spec.orderId) lines.push(`${spec.orderLabel}: ${spec.orderId}`);
  lines.push(
    `Sold To: ${spec.customer}`,
    `Product: ${spec.product}`,
    `Brand: ${spec.brand}`,
    `Model No: ${spec.modelNumber}`
  );
  if (spec.serialNumber) {
    // The primary identifier per category: serial / chassis VIN / IMEI / hallmark HUID.
    lines.push(
      spec.platform === "dealer" && spec.registrationNumber
        ? `Chassis No: ${spec.serialNumber}`
        : `Serial No: ${spec.serialNumber}`
    );
  }
  if (spec.registrationNumber) lines.push(`Regn No: ${spec.registrationNumber}`);
  if (spec.engineNumber) lines.push(`Engine No: ${spec.engineNumber}`);
  if (spec.purity) lines.push(`Purity: ${spec.purity}`);
  if (spec.weightGrams !== undefined) {
    lines.push(`Gross Weight: ${spec.weightGrams.toFixed(3)} g`);
  }
  lines.push(
    `Unit Price: ${formatMoney(spec.price)}`,
    `Tax (GST ${spec.gstRate}%): ${formatMoney(tax)}`,
    `${spec.totalLabel}: ${formatMoney(total)}`,
    `Warranty: ${spec.warrantyMonths} months`,
    "Thank you for shopping with us."
  );
  return lines;
}

/** Realistic multi-line, text-layer PDF invoice in the platform's layout. */
async function buildInvoicePdf(spec: InvoiceSpec): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]);
  const helvetica = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  page.drawText(spec.header, {
    x: 50, y: 780, size: 20, font: bold, color: rgb(0.1, 0.1, 0.12),
  });
  page.drawText("Tax Invoice", {
    x: 50, y: 760, size: 10, font: helvetica, color: rgb(0.45, 0.45, 0.5),
  });
  page.drawText(spec.sellerEntity, {
    x: 50, y: 748, size: 10, font: helvetica, color: rgb(0.45, 0.45, 0.5),
  });
  page.drawText("INVOICE", {
    x: 50, y: 724, size: 12, font: bold, color: rgb(0.1, 0.1, 0.12),
  });
  page.drawLine({
    start: { x: 50, y: 712 }, end: { x: 545, y: 712 },
    thickness: 1, color: rgb(0.75, 0.75, 0.8),
  });

  let y = 690;
  for (const line of invoiceLines(spec)) {
    page.drawText(line, {
      x: 50, y, size: 11, font: helvetica, color: rgb(0.1, 0.1, 0.12),
    });
    y -= 22;
  }
  return Buffer.from(await pdf.save());
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Poor-quality scanned invoice: SVG raster -> downscale -> blur -> JPEG artifacts. */
async function buildDegradedInvoicePng(spec: InvoiceSpec): Promise<Buffer> {
  const lines = invoiceLines(spec);
  const body = lines
    .map(
      (line, index) =>
        `<text x="40" y="${130 + index * 34}" font-size="21" fill="#111">${escapeXml(line)}</text>`
    )
    .join("");
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="680">
      <rect width="900" height="680" fill="white"/>
      <text x="40" y="60" font-size="30" font-weight="bold" fill="#111">${escapeXml(spec.header)}</text>
      <text x="40" y="88" font-size="14" fill="#444">Tax Invoice</text>
      ${body}
    </svg>`
  );
  const raster = await sharp(svg).resize({ width: 900 }).png().toBuffer();
  const degraded = await sharp(raster)
    .resize({ width: 495 })
    .blur(1.8)
    .jpeg({ quality: 30 })
    .toBuffer();
  return sharp(degraded).png().toBuffer();
}

// ---------------------------------------------------------------------------
// Scenarios — each mimics a real platform invoice (sample data)
// ---------------------------------------------------------------------------

interface DemoScenario {
  id: string;
  label: string;
  expected: VerificationStatus;
  asPng?: boolean;
  fileBaseName: string;
  product: {
    name: string;
    brand: string;
    category: string;
    modelNumber: string;
    serialNumber: string | null;
    warrantyMonths: number;
    registrationNumber?: string | null;
    engineNumber?: string | null;
    purity?: string | null;
    weightGrams?: number | null;
  };
  invoice: InvoiceSpec;
  verifiedAt: Date;
}

// Demo GSTINs — syntactically real (valid state code, PAN shape, checksum)
// but generated for demo documents only, never registered.
const GST_AMAZON = makeDemoGstin("07", "AABCU9603R");
const GST_FLIPKART = makeDemoGstin("29", "AAECR1234F");
const GST_ZEPTO = makeDemoGstin("27", "AAACL4455K");
const GST_BLINKIT = makeDemoGstin("29", "AAECB7789M");
const GST_CROMA = makeDemoGstin("27", "AAACI2345G");
const GST_HONDA = makeDemoGstin("27", "AAACH9876L");
const GST_TANISHQ = makeDemoGstin("33", "AAACT5432N");
const GST_KIRLOSKAR = makeDemoGstin("07", "AABCK3211P");
const GST_GODREJ = makeDemoGstin("07", "AACCG1122Q");

function buildScenarios(): DemoScenario[] {
  const now = Date.now();
  return [
    {
      id: "amazon-verified",
      label: "Amazon India invoice — OnePlus 12R, everything matches",
      expected: "verified",
      fileBaseName: "amazon-oneplus-12r",
      product: {
        name: "OnePlus 12R 5G",
        brand: "OnePlus",
        category: "smartphones",
        modelNumber: "CPH2611",
        serialNumber: "OP12RDEMO0042",
        warrantyMonths: 12,
      },
      invoice: {
        platform: "amazon",
        header: "amazon.in",
        sellerEntity: "Sunrise Retail India Private Limited",
        sellerAddress: "221, Outer Ring Road, Bengaluru 560103, Karnataka",
        gstin: GST_AMAZON,
        invoiceNumber: "KA-2024-1234567",
        orderId: "402-1234567-7654321",
        orderLabel: "Order ID",
        invoiceDate: daysAgo(65),
        customer: "Aarav Sharma",
        product: "OnePlus 12R 5G",
        brand: "OnePlus",
        modelNumber: "CPH2611",
        serialNumber: "OP12RDEMO0042",
        price: 42000.0,
        gstRate: 18,
        totalLabel: "Grand Total",
        warrantyMonths: 12,
      },
      verifiedAt: new Date(now - 45 * DAY_MS),
    },
    {
      id: "flipkart-mismatch",
      label: "Flipkart invoice — Samsung laptop, model number mismatch",
      expected: "flagged",
      fileBaseName: "flipkart-galaxy-book2",
      product: {
        name: "Samsung Galaxy Book2 Pro",
        brand: "Samsung",
        category: "laptops",
        modelNumber: "NP950XDB",
        serialNumber: "SGBook2DEMO0071",
        warrantyMonths: 12,
      },
      invoice: {
        platform: "flipkart",
        header: "Flipkart",
        sellerEntity: "Grand Tech Retail Private Limited",
        sellerAddress: "Building 9, Marathahalli, Bengaluru 560037, Karnataka",
        gstin: GST_FLIPKART,
        invoiceNumber: "IN06242400123456",
        orderId: "OD3295817041605",
        orderLabel: "Order ID",
        invoiceDate: daysAgo(21),
        customer: "Sarah Smith",
        product: "Samsung Galaxy Book2 Pro",
        brand: "Samsung",
        modelNumber: "NP950XED",
        serialNumber: "SGBook2DEMO0071",
        price: 89990.0,
        gstRate: 18,
        totalLabel: "Invoice Value",
        warrantyMonths: 12,
      },
      verifiedAt: new Date(now - 20 * DAY_MS),
    },
    {
      id: "zepto-missing-serial",
      label: "Zepto invoice — Philips kettle, serial missing on the bill",
      expected: "manual_review",
      fileBaseName: "zepto-philips-kettle",
      product: {
        name: "Philips HD9300 Electric Kettle",
        brand: "Philips",
        category: "appliances",
        modelNumber: "HD9300/06",
        serialNumber: "PH9300DEMO0088",
        warrantyMonths: 24,
      },
      invoice: {
        platform: "zepto",
        header: "Zepto",
        sellerEntity: "Zepto Retail Private Limited",
        sellerAddress: "Plot 21, Powai, Mumbai 400076, Maharashtra",
        gstin: GST_ZEPTO,
        invoiceNumber: "ZP-2024-0001234",
        orderId: "ZP4829103",
        orderLabel: "Order Number",
        invoiceDate: daysAgo(30),
        customer: "Priya Patel",
        product: "Philips HD9300 Electric Kettle",
        brand: "Philips",
        modelNumber: "HD9300/06",
        serialNumber: null,
        price: 2899.0,
        gstRate: 18,
        totalLabel: "Order Total",
        warrantyMonths: 24,
      },
      verifiedAt: new Date(now - 28 * DAY_MS),
    },
    {
      id: "blinkit-poor-scan",
      label: "Blinkit invoice — boAt earbuds, poor scan quality",
      expected: "manual_review",
      asPng: true,
      fileBaseName: "blinkit-boat-airdopes",
      product: {
        name: "boAt Airdopes 141 TWS Earbuds",
        brand: "boAt",
        category: "electronics",
        modelNumber: "A141",
        serialNumber: "BOAT141DEMO0093",
        warrantyMonths: 12,
      },
      invoice: {
        platform: "blinkit",
        header: "Blinkit",
        sellerEntity: "Blink Commerce Private Limited",
        sellerAddress: "Tower B, Sector 62, Gurugram 122001, Haryana",
        gstin: GST_BLINKIT,
        invoiceNumber: "BKN-2024-0099231",
        orderId: "17483291047",
        orderLabel: "Order ID",
        invoiceDate: daysAgo(14),
        customer: "Rahul Verma",
        product: "boAt Airdopes 141 TWS Earbuds",
        brand: "boAt",
        modelNumber: "A141",
        serialNumber: "BOAT141DEMO0093",
        price: 1299.0,
        gstRate: 18,
        totalLabel: "Total Paid",
        warrantyMonths: 12,
      },
      verifiedAt: new Date(now - 1 * DAY_MS),
    },
    {
      id: "croma-expired",
      label: "Croma invoice — Sony headphones, warranty expired",
      expected: "verified",
      fileBaseName: "croma-sony-xm5",
      product: {
        name: "Sony WH-1000XM5 Headphones",
        brand: "Sony",
        category: "electronics",
        modelNumber: "WH1000XM5",
        serialNumber: "SONYXM5DEMO55",
        warrantyMonths: 12,
      },
      invoice: {
        platform: "croma",
        header: "Croma",
        sellerEntity: "Infiniti Retail Limited",
        sellerAddress: "Shop 4, Linking Road, Mumbai 400050, Maharashtra",
        gstin: GST_CROMA,
        invoiceNumber: "INV/2023/045612",
        orderId: "180012345",
        orderLabel: "Order ID",
        invoiceDate: daysAgo(38 * 30),
        customer: "Michael Brown",
        product: "Sony WH-1000XM5 Headphones",
        brand: "Sony",
        modelNumber: "WH1000XM5",
        serialNumber: "SONYXM5DEMO55",
        price: 26990.0,
        gstRate: 18,
        totalLabel: "Grand Total",
        warrantyMonths: 12,
      },
      verifiedAt: new Date(now - 120 * DAY_MS),
    },
    {
      id: "amazon-duplicate",
      label: "Amazon invoice — LG TV reuses a previous invoice number",
      expected: "flagged",
      fileBaseName: "amazon-lg-oled",
      product: {
        name: 'LG 55" OLED TV',
        brand: "LG",
        category: "televisions",
        modelNumber: "OLED55C3",
        serialNumber: "LGC3DEMO0066",
        warrantyMonths: 24,
      },
      invoice: {
        platform: "amazon",
        header: "amazon.in",
        sellerEntity: "Sunrise Retail India Private Limited",
        sellerAddress: "221, Outer Ring Road, Bengaluru 560103, Karnataka",
        gstin: GST_AMAZON,
        invoiceNumber: "KA-2024-1234567", // same as the first Amazon invoice
        orderId: "402-7654321-1234567",
        orderLabel: "Order ID",
        invoiceDate: daysAgo(115),
        customer: "Alex Turner",
        product: 'LG 55" OLED TV',
        brand: "LG",
        modelNumber: "OLED55C3",
        serialNumber: "LGC3DEMO0066",
        price: 54999.0,
        gstRate: 18,
        totalLabel: "Grand Total",
        warrantyMonths: 24,
      },
      verifiedAt: new Date(now - 100 * DAY_MS),
    },
    {
      id: "honda-activa-verified",
      label: "Honda dealer invoice — Activa 6G bike, VIN + engine + registration all match",
      expected: "verified",
      fileBaseName: "honda-activa-6g",
      product: {
        name: "Honda Activa 6G DLX",
        brand: "Honda",
        category: "vehicles",
        modelNumber: "BS6 DLX",
        serialNumber: "MBH8J62C74H912345", // 17-char VIN, valid ISO 3779 check digit
        registrationNumber: "MH12AB1234",
        engineNumber: "JBH6G1234567",
        warrantyMonths: 36,
      },
      invoice: {
        platform: "dealer",
        header: "Sai Service Honda",
        sellerEntity: "Sai Service Honda Two Wheelers Private Limited",
        sellerAddress: "Shop 12, Swargate, Pune 411002, Maharashtra",
        gstin: GST_HONDA,
        invoiceNumber: "HON-2024-001188",
        orderId: null,
        orderLabel: "Order ID",
        invoiceDate: daysAgo(45),
        customer: "Aarav Sharma",
        product: "Honda Activa 6G DLX",
        brand: "Honda",
        modelNumber: "BS6 DLX",
        serialNumber: "MBH8J62C74H912345",
        price: 82000.0,
        gstRate: 28, // two-wheelers — real GST slab
        totalLabel: "Grand Total",
        warrantyMonths: 36,
        registrationNumber: "MH12AB1234",
        engineNumber: "JBH6G1234567",
      },
      verifiedAt: new Date(now - 40 * DAY_MS),
    },
    {
      id: "tanishq-gold-verified",
      label: "Tanishq bill — 22K gold kada, BIS hallmark HUID + purity + weight verified",
      expected: "verified",
      fileBaseName: "tanishq-22k-kada",
      product: {
        name: "Tanishq 22K Gold Kada",
        brand: "Tanishq",
        category: "jewellery",
        modelNumber: "50D2BPTAQA",
        serialNumber: "9A3BC1", // 6-char BIS hallmark unique ID
        purity: "22K",
        weightGrams: 12.35,
        warrantyMonths: 24,
      },
      invoice: {
        platform: "dealer",
        header: "Tanishq",
        sellerEntity: "Titan Company Limited",
        sellerAddress: "Titan Towers, Hosur Road, Bengaluru 560095, Karnataka",
        gstin: GST_TANISHQ,
        invoiceNumber: "TNQ/2024/0098765",
        orderId: null,
        orderLabel: "Order ID",
        invoiceDate: daysAgo(30),
        customer: "Priya Patel",
        product: "Tanishq 22K Gold Kada",
        brand: "Tanishq",
        modelNumber: "50D2BPTAQA",
        serialNumber: "9A3BC1",
        price: 68000.0,
        gstRate: 3, // gold — real GST slab
        totalLabel: "Grand Total",
        warrantyMonths: 24,
        purity: "22K",
        weightGrams: 12.35,
      },
      verifiedAt: new Date(now - 25 * DAY_MS),
    },
    {
      id: "kirloskar-pump-verified",
      label: "Kirloskar dealer invoice — 5HP agricultural water pump, everything matches",
      expected: "verified",
      fileBaseName: "kirloskar-5hp-pump",
      product: {
        name: "Kirloskar Chhota Chhap 5HP Water Pump",
        brand: "Kirloskar Brothers",
        category: "agricultural",
        modelNumber: "KL5CH",
        serialNumber: "KLB5HP112233",
        warrantyMonths: 24,
      },
      invoice: {
        platform: "dealer",
        header: "Kirloskar Brothers",
        sellerEntity: "Kirloskar Brothers Limited",
        sellerAddress: "Udyog Bhavan, Kirloskarwadi 416308, Maharashtra",
        gstin: GST_KIRLOSKAR,
        invoiceNumber: "KBL-2024-0004471",
        orderId: null,
        orderLabel: "Order ID",
        invoiceDate: daysAgo(60),
        customer: "Ramesh Kulkarni",
        product: "Kirloskar Chhota Chhap 5HP Water Pump",
        brand: "Kirloskar Brothers",
        modelNumber: "KL5CH",
        serialNumber: "KLB5HP112233",
        price: 18500.0,
        gstRate: 12, // agricultural pumps — real GST slab
        totalLabel: "Grand Total",
        warrantyMonths: 24,
      },
      verifiedAt: new Date(now - 50 * DAY_MS),
    },
    {
      id: "godrej-wardrobe-verified",
      label: "Godrej Interio invoice — steel wardrobe, claim-ready",
      expected: "verified",
      fileBaseName: "godrej-steel-wardrobe",
      product: {
        name: "Godrej Interio 3-Door Steel Wardrobe",
        brand: "Godrej Interio",
        category: "furniture",
        modelNumber: "STEELLOCK3",
        serialNumber: "GIWL20241187",
        warrantyMonths: 12,
      },
      invoice: {
        platform: "dealer",
        header: "Godrej Interio",
        sellerEntity: "Godrej and Boyce Manufacturing Company Limited",
        sellerAddress: "Pirojshanagar, Vikhroli, Mumbai 400079, Maharashtra",
        gstin: GST_GODREJ,
        invoiceNumber: "GIR/2024/0077889",
        orderId: null,
        orderLabel: "Order ID",
        invoiceDate: daysAgo(75),
        customer: "Neha Gupta",
        product: "Godrej Interio 3-Door Steel Wardrobe",
        brand: "Godrej Interio",
        modelNumber: "STEELLOCK3",
        serialNumber: "GIWL20241187",
        price: 32000.0,
        gstRate: 18, // furniture — real GST slab
        totalLabel: "Grand Total",
        warrantyMonths: 12,
      },
      verifiedAt: new Date(now - 70 * DAY_MS),
    },
  ];
}

// ---------------------------------------------------------------------------
// Wipe / reset helpers
// ---------------------------------------------------------------------------

async function wipeDemoData(userId: string): Promise<void> {
  const [demoInvoices, demoProducts] = await Promise.all([
    db.invoice.findMany({ where: { isDemo: true, userId }, select: { filePath: true } }),
    db.product.findMany({ where: { isDemo: true, userId }, select: { productImage: true } }),
  ]);
  const files = [
    ...demoInvoices.map((invoice) => invoice.filePath),
    ...demoProducts
      .map((product) => product.productImage)
      .filter((name): name is string => Boolean(name)),
  ];
  for (const file of files) await deleteStoredFile(file);

  await db.verificationRecord.deleteMany({ where: { isDemo: true, userId } });
  await db.warrantyRecord.deleteMany({ where: { isDemo: true, userId } });
  await db.invoice.deleteMany({ where: { isDemo: true, userId } });
  await db.product.deleteMany({ where: { isDemo: true, userId } });
  await db.notification.deleteMany({
    where: {
      userId,
      OR: [
        { title: "Welcome to ClaimCheck AI" },
        { title: "Verification summary" },
        { title: { startsWith: "Warranty expiring:" } },
      ],
    },
  });
}

export async function clearDemoData(userId: string): Promise<{ ok: boolean }> {
  await wipeDemoData(userId);
  await logAudit("demo.clear", "System", null, { scope: "demo-only" }, userId);
  return { ok: true };
}

export async function resetDemoData(userId: string): Promise<{ ok: boolean }> {
  const [invoices, products] = await Promise.all([
    db.invoice.findMany({ where: { userId }, select: { filePath: true } }),
    db.product.findMany({ where: { userId }, select: { productImage: true } }),
  ]);
  const files = [
    ...invoices.map((invoice) => invoice.filePath),
    ...products
      .map((product) => product.productImage)
      .filter((name): name is string => Boolean(name)),
  ];
  for (const file of files) await deleteStoredFile(file);

  await db.verificationRecord.deleteMany({ where: { userId } });
  await db.warrantyRecord.deleteMany({ where: { userId } });
  await db.invoice.deleteMany({ where: { userId } });
  await db.product.deleteMany({ where: { userId } });
  await db.notification.deleteMany({ where: { userId } });
  await db.auditLog.deleteMany({ where: { userId } });
  await logAudit("data.reset", "System", null, { scope: "user-data" }, userId);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Seeding
// ---------------------------------------------------------------------------

function invoicePayloadFromFields(
  fields: ExtractedField[],
  clearLowConfidence: boolean
): Record<string, string> {
  const payload: Record<string, string> = {};
  for (const field of fields) {
    if (!field.value) continue;
    if (clearLowConfidence && field.confidence < 0.5) continue;
    payload[field.key] = field.value;
  }
  return payload;
}

async function createDemoProductWithWarranty(product: {
  name: string;
  brand: string;
  category: string;
  modelNumber: string;
  serialNumber: string | null;
  warrantyMonths: number;
  purchaseDate: Date;
  registrationNumber?: string | null;
  engineNumber?: string | null;
  purity?: string | null;
  weightGrams?: number | null;
}, userId: string): Promise<void> {
  const created = await db.product.create({
    data: {
      userId,
      name: product.name,
      brand: product.brand,
      category: product.category,
      modelNumber: product.modelNumber,
      serialNumber: product.serialNumber,
      warrantyMonths: product.warrantyMonths,
      purchaseDate: product.purchaseDate,
      registrationNumber: product.registrationNumber ?? null,
      engineNumber: product.engineNumber ?? null,
      purity: product.purity ?? null,
      weightGrams: product.weightGrams ?? null,
      isDemo: true,
    },
  });
  const analysis = computeWarranty({
    purchaseDate: product.purchaseDate,
    warrantyMonths: product.warrantyMonths,
    warrantyType: "standard",
  });
  await db.warrantyRecord.create({
    data: {
      userId,
      productId: created.id,
      startDate: analysis.startDate,
      endDate: analysis.endDate,
      durationMonths: analysis.durationMonths,
      warrantyType: "standard",
      status: analysis.status === "not_started" ? "upcoming" : analysis.status,
      isDemo: true,
    },
  });
}

export async function seedDemoData(userId: string): Promise<DemoSeedResult> {
  await wipeDemoData(userId);
  const scenarios = buildScenarios();
  const outcomes: { id: string; expected: string; actual: string }[] = [];

  for (const scenario of scenarios) {
    const fileBuffer = scenario.asPng
      ? await buildDegradedInvoicePng(scenario.invoice)
      : await buildInvoicePdf(scenario.invoice);

    const { uploadResult } = await processUpload({
      buffer: fileBuffer,
      fileName: scenario.asPng
        ? `${scenario.fileBaseName}.png`
        : `${scenario.fileBaseName}.pdf`,
      mimeType: scenario.asPng ? "image/png" : "application/pdf",
      aiAssist: false,
      isDemo: true,
      userId,
    });

    const invoicePayload = invoicePayloadFromFields(
      uploadResult.fields,
      Boolean(scenario.asPng)
    );

    const { overallStatus } = await runVerification(
      {
        uploadId: uploadResult.documentId,
        aiAssist: false,
        invoice: invoicePayload,
        product: {
          name: scenario.product.name,
          brand: scenario.product.brand,
          category: scenario.product.category,
          modelNumber: scenario.product.modelNumber,
          serialNumber: scenario.product.serialNumber,
          purchaseDate: toIso(scenario.invoice.invoiceDate),
          warrantyMonths: scenario.product.warrantyMonths,
          warrantyType: "standard",
          registrationNumber: scenario.product.registrationNumber ?? null,
          engineNumber: scenario.product.engineNumber ?? null,
          purity: scenario.product.purity ?? null,
          weightGrams: scenario.product.weightGrams ?? null,
        },
        notes: "Seeded demo verification",
      },
      {
        isDemo: true,
        createdAt: scenario.verifiedAt,
        suppressNotification: true,
        userId,
      }
    );

    outcomes.push({
      id: scenario.id,
      expected: scenario.expected,
      actual: overallStatus,
    });
  }

  const mismatches = outcomes.filter((o) => o.expected !== o.actual);
  if (mismatches.length > 0) {
    throw new HttpError(
      500,
      `Demo seeding produced unexpected outcomes: ${mismatches
        .map((m) => `${m.id} expected ${m.expected} but got ${m.actual}`)
        .join("; ")}. Please retry seeding.`
    );
  }

  // Extra demo products with warranties but no verification.
  await createDemoProductWithWarranty({
    name: "OnePlus 11",
    brand: "OnePlus",
    category: "smartphones",
    modelNumber: "CPH2449",
    serialNumber: "OP11DEMO77",
    warrantyMonths: 12,
    purchaseDate: daysAgo(350),
  }, userId);
  await createDemoProductWithWarranty({
    name: "MacBook Air M2",
    brand: "Apple",
    category: "laptops",
    modelNumber: "MLY33",
    serialNumber: "MACAIRDEMO88",
    warrantyMonths: 24,
    purchaseDate: daysAgo(90),
  }, userId);
  await createDemoProductWithWarranty({
    name: "Royal Enfield Classic 350",
    brand: "Royal Enfield",
    category: "vehicles",
    modelNumber: "Chrome",
    serialNumber: "MBLJ5M36C8F1234X9",
    warrantyMonths: 36,
    purchaseDate: daysAgo(200),
    registrationNumber: "KA05MJ4321",
    engineNumber: "J2K5M9876",
  }, userId);
  await createDemoProductWithWarranty({
    name: "Luminous Zelio 1100 Inverter",
    brand: "Luminous",
    category: "power",
    modelNumber: "ZEL1100",
    serialNumber: "LUMZ1100X22",
    warrantyMonths: 36,
    purchaseDate: daysAgo(150),
  }, userId);
  await createDemoProductWithWarranty({
    name: "Casio Edifice Chronograph",
    brand: "Casio",
    category: "watches",
    modelNumber: "EFV550D1A",
    serialNumber: "CASIOEFV5501",
    warrantyMonths: 24,
    purchaseDate: daysAgo(400),
  }, userId);

  // Demo notifications.
  const onePlus = await db.product.findFirst({ where: { name: "OnePlus 11", isDemo: true, userId } });
  if (onePlus) {
    const onePlusWarranty = await db.warrantyRecord.findFirst({
      where: { productId: onePlus.id },
    });
    const daysRemaining = onePlusWarranty
      ? Math.ceil((onePlusWarranty.endDate.getTime() - Date.now()) / DAY_MS)
      : 15;
    await createNotification({
      title: "Warranty expiring: OnePlus 11",
      message: `The warranty for "OnePlus 11" (OnePlus) expires on ${onePlusWarranty?.endDate.toISOString().slice(0, 10) ?? "soon"} - ${daysRemaining} days remaining. Product ID: ${onePlus.id}`,
      type: "warning",
      category: "warranty",
      userId,
    });
  }
  await createNotification({
    title: "Welcome to ClaimCheck AI",
    message:
      "Demo data has been loaded. Explore verifications, warranties, products and reports across the app.",
    type: "info",
    category: "system",
    userId,
  });
  const statusCounts = {
    verified: outcomes.filter((o) => o.actual === "verified").length,
    flagged: outcomes.filter((o) => o.actual === "flagged").length,
    manual_review: outcomes.filter((o) => o.actual === "manual_review").length,
  };
  await createNotification({
    title: "Verification summary",
    message: `Demo verification history created: ${statusCounts.verified} verified, ${statusCounts.flagged} flagged, ${statusCounts.manual_review} requiring manual review.`,
    type: "info",
    category: "verification",
    userId,
  });

  const result: DemoSeedResult = {
    created: {
      products: await db.product.count({ where: { isDemo: true, userId } }),
      invoices: await db.invoice.count({ where: { isDemo: true, userId } }),
      verifications: await db.verificationRecord.count({ where: { isDemo: true, userId } }),
      warranties: await db.warrantyRecord.count({ where: { isDemo: true, userId } }),
      notifications: 3,
    },
    scenarios: scenarios.map((scenario) => ({
      id: scenario.id,
      label: scenario.label,
      expected: scenario.expected,
    })),
  };

  await logAudit("demo.seed", "System", null, {
    verifications: result.created.verifications,
    products: result.created.products,
  }, userId);

  return result;
}
