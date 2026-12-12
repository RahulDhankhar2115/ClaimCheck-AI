"use client";

import { useCallback, useEffect, useState } from "react";

export type AppView =
  | "landing"
  | "overview"
  | "verify"
  | "history"
  | "platforms"
  | "registry"
  | "warranties"
  | "analytics"
  | "settings";

const VIEW_SET = new Set<AppView>([
  "landing",
  "overview",
  "verify",
  "history",
  "platforms",
  "registry",
  "warranties",
  "analytics",
  "settings",
]);

export interface HashRoute {
  view: AppView;
  params: Record<string, string>;
}

function parseHash(): HashRoute {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const [path, query = ""] = raw.split("?");
  const view = (path || "landing") as AppView;
  const params: Record<string, string> = {};
  new URLSearchParams(query).forEach((v, k) => (params[k] = v));
  return {
    view: VIEW_SET.has(view) ? view : "landing",
    params,
  };
}

export function navigateTo(view: AppView, params?: Record<string, string | undefined>) {
  const query = params
    ? new URLSearchParams(
        Object.entries(params).filter(([, v]) => v !== undefined) as [string, string][]
      ).toString()
    : "";
  const hash = `#/${view}${query ? `?${query}` : ""}`;
  if (window.location.hash === hash) {
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } else {
    window.location.hash = hash;
  }
}

export function useHashRoute(): HashRoute & { navigate: typeof navigateTo } {
  // Parse the hash synchronously on first render (no SSR window) so callers
  // never observe a stale "landing" default — otherwise a post-login mount
  // at #/verify could race the redirect effect and bounce to overview.
  const [route, setRoute] = useState<HashRoute>(() => {
    if (typeof window === "undefined") return { view: "landing", params: {} };
    return parseHash();
  });

  useEffect(() => {
    const update = () => setRoute(parseHash());
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  return { ...route, navigate: navigateTo };
}
