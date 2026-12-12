"use client";

// ClaimCheck AI — Settings → Overview (Account Control Center landing).
//  • Hero identity card: avatar initials, role badge, member since / last sign-in.
//  • Live workspace stats from GET /api/account/summary (private per-user counts).
//  • Privacy notice reinforcing the multi-user private-workspace model.

import { motion, useReducedMotion } from "framer-motion";
import { format, formatDistanceToNow } from "date-fns";
import {
  BadgeCheck,
  FileText,
  HardDrive,
  Lock,
  MonitorSmartphone,
  Package,
  RefreshCw,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

import { useApi } from "@/hooks/use-api";
import type { AccountSummaryDTO } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/** "Rahul Sharma" → "RS"; single word → first letter; fallback "U". */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase() || "U";
}

/** Human byte formatting: 0 → "0 B", 512 → "512 B", 2412345 → "2.4 MB". */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exponent;
  const text = exponent >= 2 && value < 100 ? value.toFixed(1) : String(Math.round(value));
  return `${text} ${units[exponent]}`;
}

/* ------------------------------------------------------------------ */
/* Stat tiles                                                          */
/* ------------------------------------------------------------------ */

interface StatTile {
  icon: LucideIcon;
  label: string;
  value: string;
  hint: string;
  iconClass: string;
}

const STAT_SPRING = { type: "spring" as const, stiffness: 320, damping: 26 };

function StatTile({ tile, index }: { tile: StatTile; index: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        reduce ? { duration: 0.01 } : { ...STAT_SPRING, delay: Math.min(index * 0.05, 0.3) }
      }
      whileHover={reduce ? undefined : { y: -3 }}
      className="rounded-xl border border-border/70 bg-card/85 p-4 shadow-xs backdrop-blur-sm transition-colors hover:border-primary/40"
    >
      <div className="flex items-center justify-between gap-2">
        <span className={cn("flex h-8 w-8 items-center justify-center rounded-lg", tile.iconClass)}>
          <tile.icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="font-display text-2xl font-semibold tabular-nums leading-none">
          {tile.value}
        </span>
      </div>
      <p className="mt-3 text-xs font-medium text-foreground">{tile.label}</p>
      <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{tile.hint}</p>
    </motion.div>
  );
}

function StatsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="rounded-xl border border-border/70 bg-card/60 p-4">
          <div className="flex items-center justify-between">
            <Skeleton className="h-8 w-8 rounded-lg" />
            <Skeleton className="h-6 w-12" />
          </div>
          <Skeleton className="mt-3 h-3 w-20" />
          <Skeleton className="mt-1.5 h-2.5 w-24" />
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Section                                                             */
/* ------------------------------------------------------------------ */

export function OverviewSection({ profileName }: { profileName?: string }) {
  const { data, loading, error, refresh } = useApi<AccountSummaryDTO>("/api/account/summary");
  const reduce = useReducedMotion();

  const account = data?.account;
  const workspace = data?.workspace;
  // The Settings profile name is the user-editable source of truth for display;
  // the account row name (registration time) is the fallback.
  const displayName = account ? profileName?.trim() || account.name : "";

  const roleLabel = account?.role === "owner" ? "Owner" : "Member";
  const roleClass =
    account?.role === "owner"
      ? "border-primary/40 bg-primary/10 text-primary"
      : "border-success/40 bg-success/10 text-success";

  const tiles: StatTile[] = workspace
    ? [
        {
          icon: Package,
          label: "Products",
          value: String(workspace.products),
          hint: "items registered in your workspace",
          iconClass: "bg-primary/12 text-primary",
        },
        {
          icon: FileText,
          label: "Invoices",
          value: String(workspace.invoices),
          hint: "uploaded purchase documents",
          iconClass: "bg-warning/12 text-warning",
        },
        {
          icon: ShieldCheck,
          label: "Verifications",
          value: String(workspace.verifications),
          hint: "claim checks executed",
          iconClass: "bg-ai/12 text-ai",
        },
        {
          icon: BadgeCheck,
          label: "Warranties",
          value: String(workspace.warranties),
          hint: "tracked coverage records",
          iconClass: "bg-electric/12 text-electric",
        },
        {
          icon: MonitorSmartphone,
          label: "Active devices",
          value: String(workspace.activeSessions),
          hint: "sessions currently signed in",
          iconClass: "bg-success/12 text-success",
        },
        {
          icon: HardDrive,
          label: "Storage used",
          value: formatBytes(workspace.documentBytes),
          hint: "total invoice document size",
          iconClass: "bg-muted text-muted-foreground",
        },
      ]
    : [];

  return (
    <div className="grid gap-4 sm:gap-6">
      {/* Hero identity card */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reduce ? { duration: 0.01 } : STAT_SPRING}
      >
        <Card className="overflow-hidden rounded-xl border-primary/20 bg-gradient-to-br from-primary/8 via-card/85 to-card/85 backdrop-blur-md">
          <CardContent className="p-5 sm:p-6">
            {loading && !account ? (
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                <Skeleton className="h-16 w-16 shrink-0 rounded-full sm:h-20 sm:w-20" />
                <div className="grid flex-1 gap-2.5">
                  <Skeleton className="h-6 w-44" />
                  <Skeleton className="h-4 w-60" />
                  <Skeleton className="h-3.5 w-72" />
                </div>
              </div>
            ) : error && !account ? (
              <div className="flex flex-col items-start gap-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-destructive">
                    Could not load account summary
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{error}</p>
                </div>
                <Button variant="outline" onClick={refresh}>
                  Retry
                </Button>
              </div>
            ) : account ? (
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                <div className="relative shrink-0">
                  <div
                    className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-primary/30 bg-primary/12 font-display text-2xl font-bold text-primary select-none sm:h-20 sm:w-20"
                    aria-hidden="true"
                  >
                    {initialsOf(displayName)}
                  </div>
                  <span
                    className="absolute -right-0.5 -bottom-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-card bg-success"
                    aria-hidden="true"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-success-foreground" />
                  </span>
                  <span className="sr-only">Account active</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="font-display text-xl font-semibold leading-tight">
                      {displayName}
                    </h3>
                    <Badge variant="outline" className={cn("gap-1", roleClass)}>
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      {roleLabel}
                    </Badge>
                  </div>
                  <p className="mt-1 truncate text-sm text-muted-foreground">{account.email}</p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span>
                      Member since{" "}
                      <time dateTime={account.createdAt}>
                        {format(new Date(account.createdAt), "d MMM yyyy")}
                      </time>
                    </span>
                    <span className="hidden h-1 w-1 rounded-full bg-border sm:inline-block" aria-hidden="true" />
                    <span>
                      {account.lastLoginAt ? (
                        <>
                          Last sign-in{" "}
                          <time dateTime={account.lastLoginAt}>
                            {formatDistanceToNow(new Date(account.lastLoginAt), { addSuffix: true })}
                          </time>
                        </>
                      ) : (
                        "Last sign-in not recorded"
                      )}
                    </span>
                  </div>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </motion.div>

      {/* Live workspace stats */}
      <div>
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display text-base font-semibold">Your workspace</h3>
            <p className="text-xs text-muted-foreground">
              Live counts of everything stored in this account&apos;s private workspace.
            </p>
          </div>
          <Button variant="outline" size="icon" className="size-8 shrink-0" onClick={refresh} aria-label="Refresh workspace stats">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
        {loading && !workspace ? (
          <StatsSkeleton />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {tiles.map((tile, i) => (
              <StatTile key={tile.label} tile={tile} index={i} />
            ))}
          </div>
        )}
      </div>

      {/* Privacy notice */}
      <Card className="rounded-xl border-success/25 bg-success/5 backdrop-blur-sm">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Lock className="h-4 w-4 text-success" aria-hidden="true" />
            Private by default
          </CardTitle>
          <CardDescription className="text-xs leading-relaxed text-muted-foreground">
            Each account has a fully private workspace — your products, invoices, verifications,
            warranties and notifications are never visible to other users.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="grid gap-2 sm:grid-cols-2">
            {[
              "Data is scoped to your account on every request — enforced server-side.",
              "Files and reports are stored per-account and isolated from other workspaces.",
              "Sessions and security events are tracked for your account only.",
              "Exports contain exactly your data — nothing from other users.",
            ].map((line) => (
              <p key={line} className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                {line}
              </p>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
