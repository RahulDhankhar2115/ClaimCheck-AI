// ClaimCheck AI — supported e-commerce platform registry.
// Returns the retailer profiles the verification engine understands,
// including their real order-id / invoice-number formats.

import { NextRequest, NextResponse } from "next/server";
import { requireSessionOr401 } from "@/lib/server/auth";
import { retailerDTOs } from "@/lib/server/retailers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const auth = await requireSessionOr401(req);
  if (auth instanceof NextResponse) return auth;

  return NextResponse.json({
    total: retailerDTOs().length,
    retailers: retailerDTOs(),
  });
}
