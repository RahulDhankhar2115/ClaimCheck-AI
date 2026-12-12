// ClaimCheck AI — notification helpers (per-user inbox).

import { db } from "@/lib/db";
import { serializeNotification } from "@/lib/server/serialize";
import type { NotificationDTO } from "@/lib/types";

type NotificationType = NotificationDTO["type"];

export async function createNotification(input: {
  title: string;
  message: string;
  type: NotificationType;
  category: string;
  userId: string | null;
}): Promise<void> {
  await db.notification.create({
    data: {
      title: input.title,
      message: input.message,
      type: input.type,
      category: input.category,
      userId: input.userId,
    },
  });
}

export async function listNotifications(
  userId: string
): Promise<{
  items: NotificationDTO[];
  unreadCount: number;
}> {
  const [rows, unreadCount] = await Promise.all([
    db.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    db.notification.count({ where: { userId, read: false } }),
  ]);
  return {
    items: rows.map(serializeNotification),
    unreadCount,
  };
}

export async function markNotificationRead(
  userId: string,
  id: string
): Promise<boolean> {
  const existing = await db.notification.findFirst({
    where: { id, userId },
  });
  if (!existing) return false;
  await db.notification.update({ where: { id }, data: { read: true } });
  return true;
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  await db.notification.updateMany({
    where: { userId, read: false },
    data: { read: true },
  });
}

const DAY_MS = 86_400_000;

/**
 * Create warranty-expiry warnings for warranties ending within the
 * threshold. Deduplicated: no unread notification with the same title and
 * product id (embedded in the message) within the last 7 days.
 */
export async function scanExpiringWarranties(
  userId: string,
  thresholdDays: number
): Promise<number> {
  const warranties = await db.warrantyRecord.findMany({
    where: { userId },
    include: { product: true },
  });
  const now = Date.now();
  const horizon = now + thresholdDays * DAY_MS;
  let created = 0;

  for (const warranty of warranties) {
    const end = warranty.endDate.getTime();
    const start = warranty.startDate.getTime();
    const active = start <= now && end >= now;
    const daysRemaining = Math.ceil((end - now) / DAY_MS);
    if (!active || end > horizon || daysRemaining < 0) continue;

    const title = `Warranty expiring: ${warranty.product.name}`;
    const message =
      `The warranty for "${warranty.product.name}" (${warranty.product.brand}) expires on ` +
      `${warranty.endDate.toISOString().slice(0, 10)} — ${daysRemaining} day${daysRemaining === 1 ? "" : "s"} remaining. ` +
      `Product ID: ${warranty.productId}`;

    const duplicates = await db.notification.findMany({
      where: { userId, title, read: false },
      orderBy: { createdAt: "desc" },
    });
    const recentDuplicate = duplicates.some(
      (existing) =>
        existing.createdAt.getTime() >= now - 7 * DAY_MS &&
        existing.message.includes(warranty.productId)
    );
    if (recentDuplicate) continue;

    await createNotification({
      title,
      message,
      type: "warning",
      category: "warranty",
      userId,
    });
    created += 1;
  }
  return created;
}
