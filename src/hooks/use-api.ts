"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface ApiState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  refresh: () => void;
}

/**
 * Lightweight data-fetching hook for GET endpoints.
 * State transitions happen only inside async callbacks (fetch resolution),
 * so no setState is called synchronously inside effect bodies.
 */
export function useApi<T>(path: string | null): ApiState<T> {
  const [state, setState] = useState<{
    key: string;
    data: T | null;
    error: string | null;
  } | null>(null);
  const [tick, setTick] = useState(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const currentKey = path ? `${path}|${tick}` : "";

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    fetch(path)
      .then(async (res) => {
        const isJson = res.headers.get("content-type")?.includes("application/json");
        const body = isJson ? await res.json().catch(() => null) : null;
        if (!res.ok) {
          throw new Error((body && (body.error || body.message)) || `Request failed (${res.status})`);
        }
        return body as T;
      })
      .then((body) => {
        if (!cancelled && mounted.current) {
          setState({ key: `${path}|${tick}`, data: body, error: null });
        }
      })
      .catch((e: Error) => {
        if (!cancelled && mounted.current) {
          setState({ key: `${path}|${tick}`, data: null, error: e.message || "Request failed" });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [path, tick]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  const current = state && state.key === currentKey ? state : null;
  const loading = !!path && !current;
  return {
    data: current ? current.data : null,
    error: current ? current.error : null,
    loading,
    refresh,
  };
}
