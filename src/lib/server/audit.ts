// ClaimCheck AI — audit logging helper. Never logs sensitive content.

import { db } from "@/lib/db";

type AuditDetails = Record<string, string | number | boolean | null>;

export async function logAudit(
  action: string,
  entity: string,
  entityId?: string | null,
  details?: AuditDetails,
  userId?: string | null
): Promise<void> {
  try {
    await db.auditLog.create({
      data: {
        action,
        entity,
        entityId: entityId ?? null,
        details: details ?? undefined,
        userId: userId ?? null,
      },
    });
  } catch {
    // Audit failures must never break the main request flow.
  }
}
