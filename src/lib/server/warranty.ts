// ClaimCheck AI — warranty period computation with correct calendar math.

import type { Eligibility, WarrantyStatus } from "@/lib/types";

const DAY_MS = 86_400_000;

/** Add months to a date with end-of-month clamping (Jan 31 + 1mo -> Feb 28). */
export function addMonths(date: Date, months: number): Date {
  const result = new Date(date.getTime());
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const daysInMonth = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)
  ).getUTCDate();
  result.setUTCDate(Math.min(day, daysInMonth));
  return result;
}

export interface WarrantyInput {
  purchaseDate: Date;
  warrantyMonths: number;
  warrantyType?: string;
}

export interface WarrantyAnalysisResult {
  status: WarrantyStatus;
  eligibility: Eligibility;
  startDate: Date;
  endDate: Date;
  daysRemaining: number;
  durationMonths: number;
  warrantyType: string;
}

export function computeWarranty(
  input: WarrantyInput
): WarrantyAnalysisResult {
  const startDate = input.purchaseDate;
  const months = Math.max(0, Math.round(input.warrantyMonths));
  const endDate = addMonths(startDate, months);
  const now = Date.now();
  let status: WarrantyStatus = "unknown";
  if (startDate.getTime() > now) status = "not_started";
  else if (endDate.getTime() < now) status = "expired";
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
    startDate,
    endDate,
    daysRemaining: Math.ceil((endDate.getTime() - now) / DAY_MS),
    durationMonths: months,
    warrantyType: input.warrantyType ?? "standard",
  };
}

/** Live status used by warranty list views (upcoming = not yet started). */
export function liveStatus(
  startDate: Date,
  endDate: Date
): "active" | "expired" | "upcoming" {
  const now = Date.now();
  if (startDate.getTime() > now) return "upcoming";
  if (endDate.getTime() < now) return "expired";
  return "active";
}
