"use client";

// Local-only UI preference store persisted in localStorage under "claimcheck:ui-prefs".
// These preferences are intentionally NOT part of the server AppSettings (the server
// normalizer drops unknown keys) — they only affect presentation in this browser.

import { useCallback, useMemo, useSyncExternalStore } from "react";

export interface UiPrefs {
  reduceMotion: boolean;
  compactSpacing: boolean;
  autoCollapseSidebar: boolean;
}

export type UiPrefKey = keyof UiPrefs;

const STORAGE_KEY = "claimcheck:ui-prefs";

const DEFAULT_PREFS: UiPrefs = {
  reduceMotion: false,
  compactSpacing: false,
  autoCollapseSidebar: false,
};

const listeners = new Set<() => void>();

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  // The "storage" event syncs changes made in other tabs of this browser.
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

/** localStorage writes do not emit "storage" in the same tab, so notify manually. */
function notifyListeners(): void {
  for (const listener of listeners) listener();
}

function parsePrefs(raw: string | null): UiPrefs {
  if (!raw) return { ...DEFAULT_PREFS };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return { ...DEFAULT_PREFS };
    const source = parsed as Record<string, unknown>;
    const read = (key: UiPrefKey): boolean => {
      const value = source[key];
      return typeof value === "boolean" ? value : DEFAULT_PREFS[key];
    };
    return {
      reduceMotion: read("reduceMotion"),
      compactSpacing: read("compactSpacing"),
      autoCollapseSidebar: read("autoCollapseSidebar"),
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function getSnapshot(): string {
  return window.localStorage.getItem(STORAGE_KEY) ?? "";
}

function getServerSnapshot(): string {
  return "";
}

/**
 * Hydration-safe localStorage-backed UI preferences.
 * SSR/hydration renders defaults; the real snapshot is adopted right after mount
 * (useSyncExternalStore guarantees no hydration mismatch).
 */
export function useUiPrefs(): { prefs: UiPrefs; setPref: (key: UiPrefKey, value: boolean) => void } {
  const raw = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const prefs = useMemo(() => parsePrefs(raw), [raw]);

  const setPref = useCallback((key: UiPrefKey, value: boolean) => {
    const current = parsePrefs(window.localStorage.getItem(STORAGE_KEY));
    const next: UiPrefs = { ...current, [key]: value };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage unavailable (private mode / quota) — preference applies to this session only.
    }
    notifyListeners();
  }, []);

  return { prefs, setPref };
}
