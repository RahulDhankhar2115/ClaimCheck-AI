// GET /api/notifications — latest 50 notifications + unread count.
// PATCH /api/notifications — mark one ({ id }) or all ({ all: true }) as read.

import { NextRequest, NextResponse } from "next/server";
import { requireSessionOr401 } from "@/lib/server/auth";
import { jsonError, handleRouteError } from "@/lib/server/errors";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/server/notifications";
import type { NotificationDTO } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const result = await listNotifications(auth.user.id);
    const body: { items: NotificationDTO[]; unreadCount: number } = {
      items: result.items,
      unreadCount: result.unreadCount,
    };
    return NextResponse.json(body);
  } catch (error) {
    return handleRouteError("GET /api/notifications", error);
  }
}

export async function PATCH(req: NextRequest): Promise<NextResponse> {
  try {
    const auth = await requireSessionOr401(req);
    if (auth instanceof NextResponse) return auth;

    const body = (await req.json().catch(() => null)) as {
      id?: unknown;
      all?: unknown;
    } | null;
    if (!body || typeof body !== "object") {
      return jsonError(400, "A JSON body with a notification id or { all: true } is required.");
    }
    if (body.all === true) {
      await markAllNotificationsRead(auth.user.id);
      return NextResponse.json({ ok: true });
    }
    if (typeof body.id === "string" && body.id) {
      const found = await markNotificationRead(auth.user.id, body.id);
      if (!found) {
        return jsonError(404, "Notification not found.");
      }
      return NextResponse.json({ ok: true });
    }
    return jsonError(400, "Provide a notification id or { all: true } to mark notifications as read.");
  } catch (error) {
    return handleRouteError("PATCH /api/notifications", error);
  }
}
