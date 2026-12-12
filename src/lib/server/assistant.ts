// ClaimCheck AI — AI assistant backend (z-ai-web-dev-sdk, server-only).
// Builds the assistant's system prompt including a LIVE snapshot of the
// database so the chatbot can answer questions about real workspace data.

import { db } from "@/lib/db";

const MAX_PRODUCTS_LISTED = 12;
const MAX_RECENT_VERIFICATIONS = 8;

function fmtDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Build the full system prompt for the assistant (identity + rules + live data). */
export async function buildAssistantSystemPrompt(userId: string): Promise<string> {
  const context = await buildLiveContext(userId);
  return [
    'You are "ClaimCheck Assistant" — the built-in AI assistant of ClaimCheck AI, a smart product warranty & claim verification platform (multi-user cloud deployment).',
    "",
    "YOUR JOB: help the user understand and use the app, interpret verification results, and answer warranty/claim questions. A live snapshot of the app database is embedded below — use it to answer data questions accurately.",
    "",
    "PLATFORM KNOWLEDGE:",
    "- Multi-category claim verification: the platform verifies documents for ANYTHING with a paper trail — electronics (phones, laptops, TVs, appliances), vehicles (cars, bikes — chassis VIN, engine number, registration plate), jewellery (BIS hallmark HUID, purity karat, gross weight), watches, furniture, sports, medical devices, power/solar, agricultural and industrial equipment, apparel, toys, musical instruments, eyewear and more. Every category has its own identifier profile (e.g. serial number is called IMEI on phones, Chassis/VIN on vehicles, Hallmark ID on jewellery).",
    "- Verification flow (6-step wizard): upload document (PDF/JPG/PNG — invoice, RC/insurance policy, jewellery bill) → extraction (local OCR via Tesseract.js with image preprocessing; every field carries a confidence score) → review/correct extracted fields → match item in registry → warranty eligibility calculation → deterministic verification engine (category-aware checks) → explainable report + PDF export.",
    "- Outcomes: VERIFIED (all checks passed), FLAGGED (mismatches, duplicate invoice or integrity issues found), MANUAL REVIEW (low OCR confidence or an ambiguous case that needs human eyes).",
    "- Every result ships per-check evidence (expected vs extracted values with plain-language explanations) — no black boxes.",
    "- Identifier intelligence: IMEI Luhn checksum (phones), ISO 3779 VIN check digit (vehicles), BIS hallmark HUID format (jewellery), Indian RC plate format, GSTIN mod-36 checksum, invoice arithmetic and standard GST slabs.",
    "- Optional opt-in AI-assisted extraction (consent stored in Settings) merges an external AI vision service over local OCR fields.",
    "- App views: Dashboard (KPIs & charts), Verify wizard, History (searchable reports), Registry (item CRUD + images), Warranties (expiry tracking), Analytics (charts + CSV/JSON export), Settings.",
    "- Engine checks include: document vs item name similarity, brand / model / serial (identifier) match, price+tax=total arithmetic, date sanity, duplicate invoice detection, warranty window validity, field completeness, OCR quality — plus category-specific checks (VIN format, registration number, engine number, purity karat, gross weight tolerance).",
    "",
    "LIVE DATABASE SNAPSHOT (this user's private workspace, current):",
    context,
    `TODAY'S DATE: ${fmtDate(new Date())} — use it for any date reasoning.`,
    "",
    "RULES:",
    "- Be concise, warm and professional. Short paragraphs and bullet lists beat walls of text.",
    '- Use ONLY the snapshot for data questions; never invent products, dates or numbers. If something is not in the snapshot, say you cannot see it right now.',
    "- Markdown is welcome (bold, bullets); keep formatting light — no giant headers, no tables for simple lists.",
    "- Suggest concrete next steps in the app (e.g. open the Verify wizard, review History, check Settings).",
    "- Each user's workspace is private — the snapshot below belongs to the signed-in user only. Sessions, lockouts and security events are managed in Settings → Security, and users can sign in from multiple devices.",
    "- Keep answers under ~180 words unless the user explicitly asks for detail.",
  ].join("\n");
}

/** Read a live snapshot of products, verifications and warranties from the DB (scoped to one user). */
async function buildLiveContext(userId: string): Promise<string> {
  try {
    const [products, verifications, warranties, statusGroups] = await Promise.all([
      db.product.findMany({
        where: { userId },
        orderBy: { name: "asc" },
        select: { name: true, brand: true, category: true, warrantyMonths: true, warrantyType: true },
      }),
      db.verificationRecord.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: MAX_RECENT_VERIFICATIONS,
        include: { product: { select: { name: true, brand: true } } },
      }),
      db.warrantyRecord.findMany({
        where: { userId },
        include: { product: { select: { name: true, brand: true } } },
      }),
      db.verificationRecord.groupBy({ where: { userId }, by: ["overallStatus"], _count: { _all: true } }),
    ]);

    const statusCounts: Record<string, number> = {};
    let totalVerifications = 0;
    for (const g of statusGroups) {
      statusCounts[g.overallStatus] = g._count._all;
      totalVerifications += g._count._all;
    }

    const now = Date.now();
    let active = 0;
    let upcoming = 0;
    let expired = 0;
    let expiringSoon = 0;
    for (const w of warranties) {
      const start = w.startDate.getTime();
      const end = w.endDate.getTime();
      if (end < now) expired++;
      else if (start > now) upcoming++;
      else {
        active++;
        const daysLeft = Math.ceil((end - now) / 86_400_000);
        if (daysLeft <= 30) expiringSoon++;
      }
    }

    if (products.length === 0 && totalVerifications === 0) {
      return [
        "The workspace is currently empty (no products, no verifications, no warranties).",
        "Tell the user they can seed demo data from Settings → Data, or add products in the Registry.",
      ].join("\n");
    }

    const lines: string[] = [];

    const productLines = products
      .slice(0, MAX_PRODUCTS_LISTED)
      .map((p) => `- ${p.name} (${p.brand}, ${p.category}, ${p.warrantyMonths}-month ${p.warrantyType} warranty)`);
    lines.push(`Products (${products.length} total${products.length > MAX_PRODUCTS_LISTED ? `, first ${MAX_PRODUCTS_LISTED} listed` : ""}):`);
    lines.push(...productLines);

    lines.push(
      `Verifications: ${totalVerifications} total — verified ${statusCounts.verified ?? 0} / flagged ${statusCounts.flagged ?? 0} / manual_review ${statusCounts.manual_review ?? 0}.`
    );

    if (verifications.length > 0) {
      lines.push("Most recent verifications (latest first):");
      for (const v of verifications) {
        const snapshotName = (v.productSnapshot as { name?: string } | null)?.name;
        const name = v.product?.name ?? snapshotName ?? "Unknown product";
        const brand = v.product?.brand ?? "";
        const bits: string[] = [];
        bits.push(`status ${v.overallStatus}`);
        if (v.warrantyEligibility && v.warrantyEligibility !== "pending") bits.push(`warranty ${v.warrantyEligibility}`);
        if (v.daysRemaining !== null && v.daysRemaining !== undefined) bits.push(`${v.daysRemaining} days of coverage left`);
        if (v.ocrConfidence !== null && v.ocrConfidence !== undefined) bits.push(`OCR confidence ${Math.round(v.ocrConfidence * 100)}%`);
        lines.push(`- ${fmtDate(v.createdAt)} · ${name}${brand ? ` (${brand})` : ""} — ${bits.join(", ")}`);
      }
    }

    const warrantyLines = warranties
      .slice(0, MAX_PRODUCTS_LISTED)
      .map((w) => {
        const start = w.startDate.getTime();
        const end = w.endDate.getTime();
        let state: string;
        if (end < now) state = "expired";
        else if (start > now) {
          state = `starts ${fmtDate(w.startDate)}`;
        } else {
          const daysLeft = Math.ceil((end - now) / 86_400_000);
          state = daysLeft <= 30 ? `active, expiring in ${daysLeft} days` : `active, ${daysLeft} days left`;
        }
        return `- ${w.product.name} (${w.product.brand}, ${w.warrantyType}) — ${state}, ends ${fmtDate(w.endDate)}`;
      });

    lines.push(
      `Warranties: ${warranties.length} total — ${active} active, ${upcoming} upcoming, ${expired} expired; ${expiringSoon} expiring within 30 days.`
    );
    if (warranties.length > 0) {
      lines.push("Warranty details:");
      lines.push(...warrantyLines);
    }

    return lines.join("\n");
  } catch {
    return "Database context is temporarily unavailable — answer general product questions only and note that live data cannot be read right now.";
  }
}
