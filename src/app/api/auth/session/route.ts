// GET /api/auth/session — current authentication state.
// Also reports `setupRequired` (no account exists yet) so the client can offer
// first-run account creation instead of sign-in.

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, serializeUser } from "@/lib/server/auth";
import { handleRouteError } from "@/lib/server/errors";

export const runtime = "nodejs";

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const session = await requireSession(req);
    if (session) {
      return NextResponse.json({
        authenticated: true,
        setupRequired: false,
        user: serializeUser(session.user),
      });
    }

    const userCount = await db.user.count();
    return NextResponse.json({
      authenticated: false,
      setupRequired: userCount === 0,
    });
  } catch (error) {
    return handleRouteError("GET /api/auth/session", error);
  }
}
