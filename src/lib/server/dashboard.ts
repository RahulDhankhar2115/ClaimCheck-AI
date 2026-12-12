// ClaimCheck AI — dashboard summary and analytics computed from the database.

import { db } from "@/lib/db";
import type { VerificationRecord } from "@prisma/client";
import {
  historyRow,
  liveWarrantyStatus,
  readChecks,
  readProductSnapshot,
} from "@/lib/server/serialize";
import type {
  AnalyticsData,
  DashboardSummary,
  HistoryRow,
} from "@/lib/types";

const DAY_MS = 86_400_000;

interface MonthBucket {
  year: number;
  month: number;
  label: string;
}

function buildBuckets(count: number): MonthBucket[] {
  const now = new Date();
  const buckets: MonthBucket[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    buckets.push({
      year: date.getUTCFullYear(),
      month: date.getUTCMonth(),
      label: date.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }),
    });
  }
  return buckets;
}

function categoryOf(
  record: VerificationRecord,
  productCategories: Map<string, string>
): string {
  const fromSnapshot = readProductSnapshot(record)?.category;
  if (typeof fromSnapshot === "string" && fromSnapshot) return fromSnapshot;
  if (record.productId) return productCategories.get(record.productId) ?? "other";
  return "other";
}

function ocrBucket(confidence: number | null): "excellent" | "good" | "fair" | "poor" | "none" {
  if (confidence === null || confidence === undefined) return "none";
  if (confidence >= 0.9) return "excellent";
  if (confidence >= 0.7) return "good";
  if (confidence >= 0.5) return "fair";
  return "poor";
}

export async function getDashboardSummary(userId: string): Promise<DashboardSummary> {
  const [verifications, warranties, totalProducts, demoProductsCount] = await Promise.all([
    db.verificationRecord.findMany({ where: { userId }, orderBy: { createdAt: "desc" } }),
    db.warrantyRecord.findMany({ where: { userId }, include: { product: true } }),
    db.product.count({ where: { userId } }),
    db.product.count({ where: { userId, isDemo: true } }),
  ]);

  const verified = verifications.filter((v) => v.overallStatus === "verified").length;
  const flagged = verifications.filter((v) => v.overallStatus === "flagged").length;
  const manualReview = verifications.filter((v) => v.overallStatus === "manual_review").length;
  const total = verifications.length;

  let activeWarranties = 0;
  let expiringSoon = 0;
  let expiredWarranties = 0;
  for (const warranty of warranties) {
    const status = liveWarrantyStatus(warranty.startDate, warranty.endDate);
    if (status === "active") {
      activeWarranties += 1;
      const daysRemaining = Math.ceil((warranty.endDate.getTime() - Date.now()) / DAY_MS);
      if (daysRemaining <= 30) expiringSoon += 1;
    } else if (status === "expired") {
      expiredWarranties += 1;
    }
  }

  const confidences = verifications
    .map((v) => v.ocrConfidence)
    .filter((c): c is number => c !== null && c !== undefined);
  const avgOcrConfidence =
    confidences.length > 0
      ? confidences.reduce((sum, c) => sum + c, 0) / confidences.length
      : null;

  const buckets = buildBuckets(6);
  const monthlyTrend = buckets.map((bucket) => {
    const inBucket = verifications.filter(
      (v) =>
        v.createdAt.getUTCFullYear() === bucket.year &&
        v.createdAt.getUTCMonth() === bucket.month
    );
    return {
      month: bucket.label,
      verified: inBucket.filter((v) => v.overallStatus === "verified").length,
      flagged: inBucket.filter((v) => v.overallStatus === "flagged").length,
      manual: inBucket.filter((v) => v.overallStatus === "manual_review").length,
      total: inBucket.length,
    };
  });

  const products = await db.product.findMany({ where: { userId }, select: { id: true, category: true } });
  const productCategories = new Map(products.map((p) => [p.id, p.category]));
  const categoryCounts = new Map<string, number>();
  for (const record of verifications) {
    const category = categoryOf(record, productCategories);
    categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);
  }
  const categoryStats = [...categoryCounts.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);

  const recent: HistoryRow[] = verifications.slice(0, 8).map(historyRow);

  return {
    totalVerifications: total,
    verified,
    flagged,
    manualReview,
    successRate: total === 0 ? 0 : verified / total,
    activeWarranties,
    expiringSoon,
    expiredWarranties,
    totalProducts,
    avgOcrConfidence,
    recent,
    statusDistribution: [
      { name: "Verified", value: verified, key: "verified" },
      { name: "Flagged", value: flagged, key: "flagged" },
      { name: "Manual Review", value: manualReview, key: "manual_review" },
    ],
    monthlyTrend,
    categoryStats,
    isEmpty: total === 0,
    hasDemoData:
      verifications.some((v) => v.isDemo) ||
      warranties.some((w) => w.isDemo) ||
      demoProductsCount > 0,
  };
}

export async function getAnalytics(
  userId: string,
  from: Date | null,
  to: Date | null
): Promise<AnalyticsData> {
  const createdAtFilter = {
    ...(from ? { gte: from } : {}),
    ...(to ? { lte: to } : {}),
  };
  const [verifications, warranties, products] = await Promise.all([
    db.verificationRecord.findMany({
      where: {
        userId,
        ...(Object.keys(createdAtFilter).length ? { createdAt: createdAtFilter } : {}),
      },
      orderBy: { createdAt: "desc" },
    }),
    db.warrantyRecord.findMany({ where: { userId } }),
    db.product.findMany({ where: { userId }, select: { id: true, category: true } }),
  ]);

  const total = verifications.length;
  const verified = verifications.filter((v) => v.overallStatus === "verified").length;
  const flagged = verifications.filter((v) => v.overallStatus === "flagged").length;
  const manualReview = verifications.filter((v) => v.overallStatus === "manual_review").length;

  const warrantyCounts = { active: 0, expired: 0, not_started: 0, unknown: 0 };
  for (const warranty of warranties) {
    const status = liveWarrantyStatus(warranty.startDate, warranty.endDate);
    if (status === "active") warrantyCounts.active += 1;
    else if (status === "expired") warrantyCounts.expired += 1;
    else warrantyCounts.not_started += 1;
  }

  const productCategories = new Map(products.map((p) => [p.id, p.category]));
  const categoryCounts = new Map<string, number>();
  for (const record of verifications) {
    const category = categoryOf(record, productCategories);
    categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);
  }

  const buckets = buildBuckets(12);
  const monthlyVolume = buckets.map((bucket) => {
    const inBucket = verifications.filter(
      (v) =>
        v.createdAt.getUTCFullYear() === bucket.year &&
        v.createdAt.getUTCMonth() === bucket.month
    );
    return {
      month: bucket.label,
      total: inBucket.length,
      verified: inBucket.filter((v) => v.overallStatus === "verified").length,
      flagged: inBucket.filter((v) => v.overallStatus === "flagged").length,
      manual: inBucket.filter((v) => v.overallStatus === "manual_review").length,
    };
  });

  const inconsistencyCounts = new Map<string, number>();
  for (const record of verifications) {
    for (const check of readChecks(record)) {
      if (check.result === "mismatch" || check.result === "missing") {
        inconsistencyCounts.set(check.name, (inconsistencyCounts.get(check.name) ?? 0) + 1);
      }
    }
  }
  const commonInconsistencies = [...inconsistencyCounts.entries()]
    .map(([check, count]) => ({ check, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const ocrQuality = { excellent: 0, good: 0, fair: 0, poor: 0, none: 0 };
  for (const record of verifications) {
    ocrQuality[ocrBucket(record.ocrConfidence)] += 1;
  }

  return {
    successRate: total === 0 ? 0 : verified / total,
    flaggedRate: total === 0 ? 0 : flagged / total,
    manualReviewRate: total === 0 ? 0 : manualReview / total,
    total,
    warrantyDistribution: [
      { name: "Active", value: warrantyCounts.active, key: "active" },
      { name: "Expired", value: warrantyCounts.expired, key: "expired" },
      { name: "Not Started", value: warrantyCounts.not_started, key: "not_started" },
      { name: "Unknown", value: warrantyCounts.unknown, key: "unknown" },
    ],
    categoryDistribution: [...categoryCounts.entries()]
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value),
    monthlyVolume,
    commonInconsistencies,
    ocrQuality,
    dateRange: { from: from ? from.toISOString() : null, to: to ? to.toISOString() : null },
    isEmpty: total === 0,
  };
}
