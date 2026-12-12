"use client";

// Full-view skeleton shown while a lazily loaded view chunk (next/dynamic)
// resolves. Uses cheap CSS animation (animate-pulse) instead of JS-driven
// motion so it never competes with the chunk being downloaded/parsed.

import { cn } from "@/lib/utils";

export function ViewSkeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn("w-full space-y-6 p-1", className)}
    >
      {/* Header row */}
      <div className="space-y-2">
        <div className="h-7 w-56 max-w-full animate-pulse rounded-lg bg-muted" />
        <div className="h-4 w-80 max-w-full animate-pulse rounded bg-muted/70" />
      </div>

      {/* Stat / card grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-border/60 bg-card/50 p-4">
            <div className="h-3.5 w-20 animate-pulse rounded bg-muted" />
            <div className="mt-3 h-8 w-28 animate-pulse rounded bg-muted/70" />
            <div className="mt-3 h-2.5 w-36 animate-pulse rounded-full bg-muted/50" />
          </div>
        ))}
      </div>

      {/* Two-column content */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-border/60 bg-card/50 p-4 lg:col-span-2">
          <div className="h-4 w-32 animate-pulse rounded bg-muted" />
          <div className="mt-4 space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="h-9 w-9 shrink-0 animate-pulse rounded-lg bg-muted/70" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3 w-3/5 animate-pulse rounded bg-muted/70" />
                  <div className="h-2.5 w-2/5 animate-pulse rounded bg-muted/40" />
                </div>
                <div className="h-5 w-16 animate-pulse rounded-full bg-muted/50" />
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-xl border border-border/60 bg-card/50 p-4">
          <div className="h-4 w-28 animate-pulse rounded bg-muted" />
          <div className="mt-4 h-52 animate-pulse rounded-lg bg-muted/40" />
          <div className="mt-4 h-3 w-3/4 animate-pulse rounded bg-muted/60" />
          <div className="mt-2 h-3 w-1/2 animate-pulse rounded bg-muted/40" />
        </div>
      </div>

      <span className="sr-only">Loading view…</span>
    </div>
  );
}
