// ClaimCheck AI — professional PDF verification report (pdf-lib).
// Multi-page, text-wrapped, color-coded status banner and checklist table.

import { degrees, PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { CheckResult, VerificationReport } from "@/lib/types";

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 50;
const CONTENT_W = PAGE_W - MARGIN * 2;

const COLOR = {
  // ClaimCheck AI brand — Graphite text on white paper, Coral/Lime status accents.
  text: rgb(0.09, 0.09, 0.09), // #171717 Graphite
  muted: rgb(0.34, 0.33, 0.32), // #57534E
  light: rgb(0.96, 0.96, 0.95), // #F5F5F4 Warm White
  rule: rgb(0.89, 0.88, 0.87),
  white: rgb(1, 1, 1),
  // Banner fills (light brand hues with graphite text on top)
  verified: rgb(0xa3 / 255, 0xe6 / 255, 0x35 / 255), // Lime #A3E635
  flagged: rgb(0xff / 255, 0x78 / 255, 0x49 / 255), // Coral #FF7849
  manual: rgb(0xd6 / 255, 0xd3 / 255, 0xd1 / 255), // Warm gray #D6D3D1
  // Text-safe darker shades for inline result labels on white paper
  verifiedText: rgb(0x4d / 255, 0x7c / 255, 0x0f / 255), // #4D7C0F
  flaggedText: rgb(0xd9 / 255, 0x54 / 255, 0x2b / 255), // #D9542B
  manualText: rgb(0x57 / 255, 0x53 / 255, 0x4e / 255), // #57534E
};

function statusColor(status: string) {
  if (status === "verified") return COLOR.verified;
  if (status === "flagged") return COLOR.flagged;
  return COLOR.manual;
}

function resultColor(result: CheckResult["result"]) {
  if (result === "pass") return COLOR.verifiedText;
  if (result === "mismatch") return COLOR.flaggedText;
  if (result === "warning") return COLOR.manualText;
  return COLOR.muted;
}

function statusLabel(status: string): string {
  if (status === "verified") return "Verified";
  if (status === "flagged") return "Flagged";
  if (status === "manual_review") return "Manual Review";
  return status;
}

/** Keep text within WinAnsi-safe characters for StandardFonts. */
function safeText(value: string): string {
  return (
    value
      .replace(/₹/g, "Rs.")
      .replace(/[—–]/g, "-")
      .replace(/[’‘]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/…/g, "...")
      // Drop anything outside Latin-1 supplement.
      .replace(/[^\u0000-\u00ff]/g, "")
  );
}

interface FontPair {
  regular: Awaited<ReturnType<PDFDocument["embedFont"]>>;
  bold: Awaited<ReturnType<PDFDocument["embedFont"]>>;
}

class ReportCanvas {
  private y = PAGE_H - MARGIN;
  constructor(
    private readonly doc: PDFDocument,
    private readonly fonts: FontPair
  ) {
    // Create the first page immediately so drawing can begin.
    this.newPage();
  }

  newPage() {
    const page = this.doc.addPage([PAGE_W, PAGE_H]);
    this.y = PAGE_H - MARGIN;
    return page;
  }

  currentPage() {
    const pages = this.doc.getPages();
    return pages[pages.length - 1];
  }

  fontsForFooter() {
    return this.fonts.regular;
  }

  ensureSpace(needed: number) {
    if (this.y - needed < MARGIN + 70) this.newPage();
  }

  get cursorY() {
    return this.y;
  }

  setCursorY(y: number) {
    this.y = y;
  }

  text(
    value: string,
    x: number,
    y: number,
    options: {
      size?: number;
      bold?: boolean;
      color?: ReturnType<typeof rgb>;
      align?: "left" | "right" | "center";
      width?: number;
    } = {}
  ) {
    const page = this.currentPage();
    const font = options.bold ? this.fonts.bold : this.fonts.regular;
    const size = options.size ?? 10;
    const color = options.color ?? COLOR.text;
    const safe = safeText(value);
    let drawX = x;
    if (options.align === "right") {
      drawX = x - font.widthOfTextAtSize(safe, size);
    } else if (options.align === "center" && options.width) {
      drawX = x + (options.width - font.widthOfTextAtSize(safe, size)) / 2;
    }
    page.drawText(safe, { x: drawX, y, size, font, color });
  }

  textWidth(value: string, size: number, bold: boolean) {
    const font = bold ? this.fonts.bold : this.fonts.regular;
    return font.widthOfTextAtSize(safeText(value), size);
  }

  rect(x: number, y: number, width: number, height: number, fill: ReturnType<typeof rgb>) {
    this.currentPage().drawRectangle({ x, y, width, height, color: fill });
  }

  line(x1: number, y1: number, x2: number, y2: number, color = COLOR.rule, thickness = 0.7) {
    this.currentPage().drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, color, thickness });
  }

  wrap(value: string, size: number, maxWidth: number, bold = false): string[] {
    const font = bold ? this.fonts.bold : this.fonts.regular;
    const safe = safeText(value);
    const words = safe.split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const lines: string[] = [];
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current) lines.push(current);
      // Hard-split words wider than the column.
      let chunk = word;
      while (font.widthOfTextAtSize(chunk, size) > maxWidth && chunk.length > 1) {
        const fit = Math.max(
          1,
          Math.floor((maxWidth / font.widthOfTextAtSize(chunk, size)) * chunk.length)
        );
        lines.push(chunk.slice(0, fit));
        chunk = chunk.slice(fit);
      }
      current = chunk;
    }
    if (current) lines.push(current);
    return lines;
  }
}

export async function buildVerificationReportPdf(
  report: VerificationReport
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle("ClaimCheck AI Warranty Verification Report");
  pdf.setCreator("ClaimCheck AI");
  const fonts: FontPair = {
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
  };
  const canvas = new ReportCanvas(pdf, fonts);
  drawHeader(canvas, report);
  drawStatusBanner(canvas, report);
  drawSummaryGrid(canvas, report);
  drawChecklist(canvas, report);
  drawWarrantySection(canvas, report);
  drawInvoiceSection(canvas, report);
  drawFootersAndWatermark(pdf, canvas, report);
  return pdf.save();
}

function drawHeader(canvas: ReportCanvas, report: VerificationReport) {
  canvas.text("ClaimCheck AI", MARGIN, canvas.cursorY, { size: 20, bold: true, color: COLOR.flaggedText });
  canvas.text("Warranty Verification Report", MARGIN, canvas.cursorY - 18, {
    size: 11,
    color: COLOR.muted,
  });
  const created = new Date(report.createdAt);
  canvas.text(
    `Report ${report.id}`,
    PAGE_W - MARGIN,
    canvas.cursorY,
    { size: 8, color: COLOR.muted, align: "right" }
  );
  canvas.text(
    `Generated ${created.toISOString().slice(0, 10)}`,
    PAGE_W - MARGIN,
    canvas.cursorY - 11,
    { size: 8, color: COLOR.muted, align: "right" }
  );
  canvas.setCursorY(canvas.cursorY - 34);
  canvas.line(MARGIN, canvas.cursorY, PAGE_W - MARGIN, canvas.cursorY, COLOR.rule, 1);
  canvas.setCursorY(canvas.cursorY - 26);
}

function drawStatusBanner(canvas: ReportCanvas, report: VerificationReport) {
  const label =
    report.overallStatus === "verified"
      ? "VERIFIED"
      : report.overallStatus === "flagged"
        ? "FLAGGED - REVIEW REQUIRED"
        : "MANUAL REVIEW REQUIRED";
  canvas.rect(MARGIN, canvas.cursorY - 40, CONTENT_W, 40, statusColor(report.overallStatus));
  // Light brand fills (lime/coral/warm gray) take graphite text for contrast
  canvas.text(label, MARGIN, canvas.cursorY - 26, {
    size: 15,
    bold: true,
    color: COLOR.text,
    align: "center",
    width: CONTENT_W,
  });
  canvas.setCursorY(canvas.cursorY - 58);
}

function summaryCell(
  canvas: ReportCanvas,
  x: number,
  y: number,
  label: string,
  value: string
) {
  const width = (CONTENT_W - 16) / 3;
  canvas.rect(x, y - 40, width, 46, COLOR.light);
  canvas.text(label.toUpperCase(), x + 10, y - 12, { size: 7.5, color: COLOR.muted });
  const lines = canvas.wrap(value, 11.5, width - 20, true);
  canvas.text(lines[0] ?? "-", x + 10, y - 28, { size: 11.5, bold: true });
}

function drawSummaryGrid(canvas: ReportCanvas, report: VerificationReport) {
  const cellW = (CONTENT_W - 16) / 3;
  const rows: { label: string; value: string }[][] = [
    [
      { label: "Overall status", value: statusLabel(report.overallStatus) },
      { label: "Warranty eligibility", value: report.warranty.eligibility.replace("_", " ") },
      { label: "Warranty status", value: report.warranty.status.replace("_", " ") },
    ],
    [
      { label: "Warranty expiry", value: report.warranty.endDate ? report.warranty.endDate.slice(0, 10) : "Not available" },
      {
        label: "Days remaining",
        value:
          report.warranty.daysRemaining === null || report.warranty.daysRemaining === undefined
            ? "Not available"
            : `${report.warranty.daysRemaining}`,
      },
      {
        label: "OCR confidence",
        value:
          report.ocrConfidence === null || report.ocrConfidence === undefined
            ? "No OCR"
            : `${Math.round(report.ocrConfidence * 100)}%`,
      },
    ],
    [
      { label: "Matched checks", value: String(report.counts.matched) },
      { label: "Mismatched checks", value: String(report.counts.mismatched) },
      { label: "Missing / warnings", value: `${report.counts.missing} / ${report.counts.warnings}` },
    ],
  ];
  let y = canvas.cursorY;
  for (const row of rows) {
    row.forEach((cell, index) => {
      summaryCell(canvas, MARGIN + index * (cellW + 8), y, cell.label, cell.value);
    });
    y -= 56;
  }
  canvas.setCursorY(y - 6);
}

function sectionTitle(canvas: ReportCanvas, title: string) {
  canvas.ensureSpace(60);
  canvas.text(title, MARGIN, canvas.cursorY, { size: 13, bold: true });
  canvas.setCursorY(canvas.cursorY - 8);
  canvas.line(MARGIN, canvas.cursorY, PAGE_W - MARGIN, canvas.cursorY, COLOR.rule, 1);
  canvas.setCursorY(canvas.cursorY - 18);
}

function drawChecklist(canvas: ReportCanvas, report: VerificationReport) {
  sectionTitle(canvas, "Verification Checklist");
  for (const check of report.checks) {
    const explanationLines = canvas.wrap(check.explanation, 8.5, CONTENT_W - 110);
    const expectedLine = check.expected ? `Expected: ${check.expected}` : "";
    const extractedLine = check.extracted ? `Extracted: ${check.extracted}` : "";
    const metaLines: string[] = [];
    if (expectedLine || extractedLine) {
      metaLines.push([expectedLine, extractedLine].filter(Boolean).join("   |   "));
    }
    const needed = 16 + metaLines.length * 11 + explanationLines.length * 11 + 14;
    canvas.ensureSpace(needed);

    canvas.text(check.name, MARGIN, canvas.cursorY, { size: 10, bold: true });
    const resultLabel =
      check.result === "pass"
        ? "PASS"
        : check.result === "mismatch"
          ? "MISMATCH"
          : check.result === "warning"
            ? "WARNING"
            : "MISSING";
    canvas.text(resultLabel, PAGE_W - MARGIN, canvas.cursorY, {
      size: 8.5,
      bold: true,
      color: resultColor(check.result),
      align: "right",
    });
    canvas.setCursorY(canvas.cursorY - 13);
    for (const meta of metaLines) {
      canvas.text(meta, MARGIN, canvas.cursorY, { size: 8, color: COLOR.muted });
      canvas.setCursorY(canvas.cursorY - 11);
    }
    for (const line of explanationLines) {
      canvas.text(line, MARGIN, canvas.cursorY, { size: 8.5, color: COLOR.text });
      canvas.setCursorY(canvas.cursorY - 11);
    }
    canvas.setCursorY(canvas.cursorY - 3);
    canvas.line(MARGIN, canvas.cursorY, PAGE_W - MARGIN, canvas.cursorY, COLOR.rule, 0.5);
    canvas.setCursorY(canvas.cursorY - 13);
  }
}

function drawWarrantySection(canvas: ReportCanvas, report: VerificationReport) {
  sectionTitle(canvas, "Warranty Analysis");
  const rows: [string, string][] = [
    ["Warranty start", report.warranty.startDate ? report.warranty.startDate.slice(0, 10) : "Not available"],
    ["Warranty end", report.warranty.endDate ? report.warranty.endDate.slice(0, 10) : "Not available"],
    [
      "Duration",
      report.warranty.durationMonths !== null && report.warranty.durationMonths !== undefined
        ? `${report.warranty.durationMonths} months`
        : "Not available",
    ],
    ["Type", String(report.warranty.warrantyType ?? "standard")],
    ["Status", report.warranty.status.replace("_", " ")],
    ["Eligibility", report.warranty.eligibility.replace("_", " ")],
  ];
  for (const [label, value] of rows) {
    canvas.ensureSpace(20);
    canvas.text(label, MARGIN, canvas.cursorY, { size: 9, color: COLOR.muted });
    canvas.text(value, MARGIN + 170, canvas.cursorY, { size: 9, bold: true });
    canvas.setCursorY(canvas.cursorY - 15);
  }
  canvas.setCursorY(canvas.cursorY - 10);
}

function drawInvoiceSection(canvas: ReportCanvas, report: VerificationReport) {
  const invoice = report.invoice;
  if (!invoice) return;
  const rows: [string, string][] = [
    ["Platform", invoice.retailerName ?? (invoice.retailer ?? "Not detected")],
    ["Order ID", invoice.orderId ?? "Not on document"],
    ["Invoice number", invoice.invoiceNumber ?? "Not on document"],
    ["Seller GSTIN", invoice.gstin ?? "Not on document"],
    ["Purchase date", invoice.purchaseDate ? invoice.purchaseDate.slice(0, 10) : "Not extracted"],
    ["Seller", invoice.sellerName ?? "Not extracted"],
    ["Customer", invoice.customerName ?? "Not extracted"],
    ["Product", invoice.productName ?? "Not extracted"],
    ["Brand", invoice.brand ?? "Not extracted"],
    ["Model number", invoice.modelNumber ?? "Not extracted"],
    ["Serial number", invoice.serialNumber ?? "Not extracted"],
    [
      "Price",
      invoice.price !== null && invoice.price !== undefined ? invoice.price.toFixed(2) : "Not extracted",
    ],
    [
      "Tax",
      invoice.taxAmount !== null && invoice.taxAmount !== undefined ? invoice.taxAmount.toFixed(2) : "Not extracted",
    ],
    [
      "Total",
      invoice.total !== null && invoice.total !== undefined ? invoice.total.toFixed(2) : "Not extracted",
    ],
  ];
  sectionTitle(canvas, "Invoice Summary");
  for (const [label, value] of rows) {
    canvas.ensureSpace(20);
    canvas.text(label, MARGIN, canvas.cursorY, { size: 9, color: COLOR.muted });
    const lines = canvas.wrap(value, 9, CONTENT_W - 180, true);
    canvas.text(lines[0] ?? "-", MARGIN + 170, canvas.cursorY, { size: 9, bold: true });
    canvas.setCursorY(canvas.cursorY - 15);
  }
}

function drawFootersAndWatermark(
  pdf: PDFDocument,
  canvas: ReportCanvas,
  report: VerificationReport
) {
  const pages = pdf.getPages();
  pages.forEach((page, index) => {
    const footerFont = canvas.fontsForFooter();
    const pageLabel = safeText(`Page ${index + 1} of ${pages.length}`);
    page.drawText(pageLabel, {
      x: PAGE_W - MARGIN - footerFont.widthOfTextAtSize(pageLabel, 8),
      y: MARGIN - 24,
      size: 8,
      font: footerFont,
      color: COLOR.muted,
    });
    page.drawText(safeText("ClaimCheck AI - Smarter Verification. Confident Decisions."), {
      x: MARGIN,
      y: MARGIN - 24,
      size: 8,
      font: footerFont,
      color: COLOR.muted,
    });
    page.drawText(safeText("Computer-generated report. Results are informational, not legally binding."), {
      x: MARGIN,
      y: MARGIN - 36,
      size: 8,
      font: footerFont,
      color: COLOR.muted,
    });
    if (report.isDemo) {
      page.drawText("DEMO DATA", {
        x: PAGE_W / 2 - 190,
        y: PAGE_H / 2 - 40,
        size: 72,
        font: footerFont,
        color: rgb(0.75, 0.75, 0.78),
        opacity: 0.35,
        rotate: degrees(-18),
      });
      page.drawText(safeText("This report was generated from demonstration data."), {
        x: MARGIN,
        y: MARGIN - 48,
        size: 8,
        font: footerFont,
        color: COLOR.muted,
      });
    }
  });
}
