// ClaimCheck AI — per-account settings persistence on the User row.
// The authenticated owner's settings; account is created via /api/auth/register.

import { db } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { logAudit } from "@/lib/server/audit";
import { HttpError } from "@/lib/server/errors";
import type { AppSettings, WarrantyType } from "@/lib/types";

const USER_EMAIL = "owner@claimcheck.local";

export const DEFAULT_SETTINGS: AppSettings = {
  profile: { name: "ClaimCheck User", email: USER_EMAIL },
  theme: "system",
  notifications: {
    expiryAlerts: true,
    expiryThresholdDays: 30,
    verificationResults: true,
  },
  ai: { enableAiAssist: false, consentGiven: false },
  warrantyDefaults: { months: 12, type: "standard" },
  data: { retentionDays: 365 },
};

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return typeof value === "object" && value !== null
    ? (value as UnknownRecord)
    : null;
}

function readBool(source: UnknownRecord, key: string, fallback: boolean): boolean {
  const value = source[key];
  return typeof value === "boolean" ? value : fallback;
}

function readNumber(
  source: UnknownRecord,
  key: string,
  fallback: number,
  min: number,
  max: number
): number {
  const value = source[key];
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.min(max, Math.max(min, Math.round(value)));
  }
  return fallback;
}

function readString(
  source: UnknownRecord,
  key: string,
  fallback: string
): string {
  const value = source[key];
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

/** Normalize arbitrary JSON into a fully valid AppSettings object. */
export function normalizeSettings(raw: unknown): AppSettings {
  const root = asRecord(raw) ?? {};
  const profile = asRecord(root.profile) ?? {};
  const notifications = asRecord(root.notifications) ?? {};
  const ai = asRecord(root.ai) ?? {};
  const warrantyDefaults = asRecord(root.warrantyDefaults) ?? {};
  const data = asRecord(root.data) ?? {};

  const theme =
    root.theme === "dark" || root.theme === "light" || root.theme === "system"
      ? root.theme
      : DEFAULT_SETTINGS.theme;
  const warrantyType: WarrantyType =
    warrantyDefaults.type === "extended" ? "extended" : "standard";

  return {
    profile: {
      name: readString(profile, "name", DEFAULT_SETTINGS.profile.name),
      email: readString(profile, "email", DEFAULT_SETTINGS.profile.email),
    },
    theme,
    notifications: {
      expiryAlerts: readBool(
        notifications,
        "expiryAlerts",
        DEFAULT_SETTINGS.notifications.expiryAlerts
      ),
      expiryThresholdDays: readNumber(
        notifications,
        "expiryThresholdDays",
        DEFAULT_SETTINGS.notifications.expiryThresholdDays,
        1,
        365
      ),
      verificationResults: readBool(
        notifications,
        "verificationResults",
        DEFAULT_SETTINGS.notifications.verificationResults
      ),
    },
    ai: {
      enableAiAssist: readBool(ai, "enableAiAssist", DEFAULT_SETTINGS.ai.enableAiAssist),
      consentGiven: readBool(ai, "consentGiven", DEFAULT_SETTINGS.ai.consentGiven),
    },
    warrantyDefaults: {
      months: readNumber(
        warrantyDefaults,
        "months",
        DEFAULT_SETTINGS.warrantyDefaults.months,
        1,
        120
      ),
      type: warrantyType,
    },
    data: {
      retentionDays: readNumber(
        data,
        "retentionDays",
        DEFAULT_SETTINGS.data.retentionDays,
        1,
        3650
      ),
    },
  };
}

export async function getAppSettings(userId: string): Promise<AppSettings> {
  const user = await findUser(userId);
  return normalizeSettings(user.settings);
}

export async function saveAppSettings(patch: unknown, userId: string): Promise<AppSettings> {
  const user = await findUser(userId);
  const current = normalizeSettings(user.settings);
  const merged = mergeSettings(current, patch);
  // Keep the account row in sync: a profile-name change also updates User.name
  // (email stays read-only — it is the login identity).
  const profileNameChanged =
    merged.profile.name !== current.profile.name &&
    merged.profile.name !== user.name;
  await db.user.update({
    where: { id: user.id },
    data: {
      settings: merged as unknown as Prisma.InputJsonValue,
      ...(profileNameChanged ? { name: merged.profile.name } : {}),
    },
  });
  await logAudit("settings.update", "User", user.id, {
    theme: merged.theme,
    aiAssist: merged.ai.enableAiAssist,
  }, userId);
  return merged;
}

function mergeSettings(current: AppSettings, patch: unknown): AppSettings {
  const root = asRecord(patch);
  if (!root) return current;
  const candidate: UnknownRecord = {
    ...current,
    ...(root as UnknownRecord),
  };
  // Preserve nested objects unless the patch provides its own object.
  for (const section of ["profile", "notifications", "ai", "warrantyDefaults", "data"]) {
    const patchSection = asRecord(root[section]);
    if (patchSection) {
      const currentSection = (current as unknown as UnknownRecord)[section] as UnknownRecord;
      candidate[section] = { ...currentSection, ...patchSection };
    }
  }
  return normalizeSettings(candidate);
}

async function findUser(userId: string) {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new HttpError(401, "Account not found. Please sign in again.");
  }
  return user;
}
