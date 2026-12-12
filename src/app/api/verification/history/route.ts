// GET /api/verification/history — filtered, sorted, paginated verification list.

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSessionOr401 } from "@/lib/server/auth";
import { jsonError, handleRouteError } from "@/lib/server/errors";
import { historyRow, readInvoiceSnapshot, readProductSnapshot } from "@/lib/server/serialize";
import type { Paged, HistoryRow } from "@/lib/types";

export const runtime = "nodejs";

const STATUS_FILTERS = new Set(["verified", "flagged", "manual_review"]);
const SORTS = new Set(["recent", "oldest", "ocr-desc", "ocr-asc"]);

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(req.url);
    const query = (searchParams.get("query") ?? "").trim().toLowerCase();
    const status = searchParams.get("status") ?? "";
    const sort = searchParams.get("sort") ?? "recent";
    const page = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);
    const pageSizeRaw = Number.parseInt(searchParams.get("pageSize") ?? "10", 10) || 10;
    const pageSize = Math.min(100, Math.max(1, pageSizeRaw));

    if (status && !STATUS_FILTERS.has(status)) {
      return jsonError(400, "Invalid status filter. Use verified, flagged or manual_review.");
    }
    if (!SORTS.has(sort)) {
      return jsonError(400, "Invalid sort. Use recent, oldest, ocr-desc or ocr-asc.");
    }

    const records = await db.verificationRecord.findMany({
      where: {
        userId: auth.user.id,
        ...(status ? { overallStatus: status } : {}),
      },
      orderBy: { createdAt: "desc" },
    });

    const filtered = query
      ? records.filter((record) => {
          const invoice = readInvoiceSnapshot(record);
          const product = readProductSnapshot(record);
          const haystack = [
            product?.name ?? "",
            product?.brand ?? "",
            invoice?.invoiceNumber ?? "",
            invoice?.productName ?? "",
            invoice?.brand ?? "",
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          return haystack.includes(query);
        })
      : records;

    const sorted = [...filtered].sort((a, b) => {
      switch (sort) {
        case "oldest":
          return a.createdAt.getTime() - b.createdAt.getTime();
        case "ocr-desc": {
          const av = a.ocrConfidence ?? -1;
          const bv = b.ocrConfidence ?? -1;
          return bv - av;
        }
        case "ocr-asc": {
          const av = a.ocrConfidence ?? 2;
          const bv = b.ocrConfidence ?? 2;
          return av - bv;
        }
        default:
          return 0; // "recent" — already sorted desc from the database.
      }
    });

    const start = (page - 1) * pageSize;
    const items: HistoryRow[] = sorted
      .slice(start, start + pageSize)
      .map((record) => historyRow(record));

    const body: Paged<HistoryRow> = {
      items,
      total: sorted.length,
      page,
      pageSize,
    };
    return NextResponse.json(body);
  } catch (error) {
    return handleRouteError("GET /api/verification/history", error);
  }
}

