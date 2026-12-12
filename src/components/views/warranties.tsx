"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { format } from "date-fns";
import { toast } from "sonner";
import { ArrowRight, BellRing, RefreshCw, ShieldCheck } from "lucide-react";

import { apiPost } from "@/lib/api-client";
import { navigateTo } from "@/lib/hash-router";
import { useApi } from "@/hooks/use-api";
import type { WarrantyDTO } from "@/lib/types";
import { DemoBadge, WarrantyBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const SORT_OPTIONS = [
  { value: "expiry-asc", label: "Expiry (soonest)" },
  { value: "expiry-desc", label: "Expiry (latest)" },
  { value: "purchase-desc", label: "Purchase (newest)" },
];

type TabValue = "all" | "active" | "expiring" | "expired";

function toWarrantyStatus(s: string): "active" | "expired" | "not_started" | "unknown" {
  if (s === "active" || s === "expired" || s === "not_started") return s;
  if (s === "upcoming") return "not_started";
  return "unknown";
}

function toDate(iso?: string | null): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function fmt(iso?: string | null): string {
  const d = toDate(iso);
  return d ? format(d, "d MMM yyyy") : "—";
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : "Request failed";
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Remaining warranty coverage as a percentage of the total duration. */
function remainingPercent(w: WarrantyDTO): number {
  if (!w.durationMonths || w.durationMonths <= 0) return 0;
  return clamp((w.daysRemaining / (w.durationMonths * 30.44)) * 100, 0, 100);
}

function toneFor(pct: number): "success" | "warning" | "destructive" {
  if (pct > 60) return "success";
  if (pct >= 30) return "warning";
  return "destructive";
}

function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function WarrantySkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton className="h-9 w-72" />
        <div className="flex gap-2">
          <Skeleton className="h-9 w-40" />
          <Skeleton className="h-9 w-10" />
        </div>
      </div>
      <Skeleton className="h-9 w-96" />
      <div className="max-h-[32rem] space-y-3 overflow-hidden">
        {Array.from({ length: 5 }).map((_, i) => (
          <Card key={i} className="rounded-xl">
            <CardContent className="grid gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="grid gap-1.5">
                  <Skeleton className="h-5 w-44" />
                  <Skeleton className="h-4 w-24" />
                </div>
                <div className="flex gap-2">
                  <Skeleton className="h-5 w-16" />
                  <Skeleton className="h-5 w-20" />
                </div>
              </div>
              <div className="flex items-center justify-between">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-4 w-16" />
              </div>
              <Skeleton className="h-2 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

function WarrantyCard({ warranty }: { warranty: WarrantyDTO }) {
  const pct = remainingPercent(warranty);
  const tone = toneFor(pct);
  const indicatorClass =
    tone === "success"
      ? "[&_[data-slot=progress-indicator]]:bg-success"
      : tone === "warning"
        ? "[&_[data-slot=progress-indicator]]:bg-warning"
        : "[&_[data-slot=progress-indicator]]:bg-muted-foreground";
  const textClass =
    tone === "success" ? "text-success" : tone === "warning" ? "text-warning" : "text-muted-foreground";

  const daysLabel =
    warranty.daysRemaining > 0
      ? `${warranty.daysRemaining} day${warranty.daysRemaining === 1 ? "" : "s"} left`
      : warranty.daysRemaining === 0
        ? "Expires today"
        : "Expired";

  return (
    <Card className="rounded-xl">
      <CardContent className="grid gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="truncate font-display text-base font-semibold leading-snug">
                {warranty.productName}
              </h3>
              {warranty.isDemo && <DemoBadge className="shrink-0" />}
            </div>
            <p className="text-sm text-muted-foreground">{warranty.brand}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <WarrantyBadge status={toWarrantyStatus(warranty.status)} />
            <Badge variant="outline" className="capitalize">
              {capitalize(warranty.warrantyType || "standard")}
            </Badge>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
          <p className="flex items-center gap-1.5 whitespace-nowrap text-sm text-muted-foreground">
            {fmt(warranty.startDate)}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            {fmt(warranty.endDate)}
          </p>
          <div className="min-w-[12rem] flex-1">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="text-muted-foreground tabular-nums">
                {warranty.durationMonths} month{warranty.durationMonths === 1 ? "" : "s"} coverage
              </span>
              <span className={`font-medium tabular-nums ${textClass}`}>{daysLabel}</span>
            </div>
            <Progress
              value={pct}
              aria-label={`${warranty.productName} warranty remaining: ${Math.round(pct)}%`}
              className={`h-2 bg-muted ${indicatorClass}`}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function WarrantyManagementView() {
  const [tab, setTab] = useState<TabValue>("all");
  const [sort, setSort] = useState("expiry-asc");
  const [scanning, setScanning] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const statusParam = tab === "active" ? "active" : tab === "expired" ? "expired" : "";
  const path = `/api/warranties?${new URLSearchParams({
    ...(statusParam ? { status: statusParam } : {}),
    sort,
  }).toString()}`;

  const { data, loading, error, refresh } = useApi<WarrantyDTO[]>(path);

  // "Expiring soon" is a client-side filter over the full list (no server filter).
  const warranties =
    tab === "expiring"
      ? (data ?? []).filter((w) => w.daysRemaining <= 30 && w.daysRemaining > 0)
      : data;

  const scanForAlerts = async () => {
    setScanning(true);
    try {
      const res = await apiPost<{ created?: number } | number>("/api/notifications/scan");
      const created = typeof res === "number" ? res : res?.created ?? 0;
      if (created > 0) {
        toast.success(`${created} alert${created === 1 ? "" : "s"} created`);
      } else {
        toast.info("No warranties are expiring within the alert threshold");
      }
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setScanning(false);
    }
  };

  const seedDemo = async () => {
    setSeeding(true);
    try {
      await apiPost("/api/demo/seed");
      toast.success("Demo data loaded");
      refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSeeding(false);
    }
  };

  if (loading && !data) return <WarrantySkeleton />;

  if (error && !data) {
    return (
      <EmptyState
        icon={ShieldCheck}
        title="Could not load warranties"
        description={error}
        action={
          <Button onClick={refresh}>
            <RefreshCw /> Retry
          </Button>
        }
      />
    );
  }

  return (
    <div className="grid gap-4 sm:gap-6">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
      >
        <div>
          <h2 className="font-display text-lg font-semibold">Warranty Management</h2>
          <p className="text-sm text-muted-foreground">
            Coverage windows recomputed from purchase dates and warranty terms.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={scanForAlerts} disabled={scanning}>
            <BellRing />
            {scanning ? "Scanning…" : "Scan for expiry alerts"}
          </Button>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className="size-10"
                onClick={refresh}
                aria-label="Refresh warranties"
              >
                <RefreshCw className={loading ? "animate-spin" : undefined} />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Refresh</TooltipContent>
          </Tooltip>
        </div>
      </motion.div>

      {/* Filters */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0.03 }}
        className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
      >
        <Tabs value={tab} onValueChange={(v) => setTab(v as TabValue)} className="w-full sm:w-auto">
          <TabsList className="w-full sm:w-auto">
            <TabsTrigger value="all" className="flex-1 sm:flex-none">
              All
            </TabsTrigger>
            <TabsTrigger value="active" className="flex-1 sm:flex-none">
              Active
            </TabsTrigger>
            <TabsTrigger value="expiring" className="flex-1 sm:flex-none">
              Expiring Soon
            </TabsTrigger>
            <TabsTrigger value="expired" className="flex-1 sm:flex-none">
              Expired
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex w-full flex-col gap-1.5 sm:w-52">
          <span className="text-xs text-muted-foreground">Sort by</span>
          <Select value={sort} onValueChange={setSort}>
            <SelectTrigger className="h-9 w-full" aria-label="Sort warranties">
              <SelectValue placeholder="Sort order" />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </motion.div>

      {/* Warranty list */}
      {data && data.length === 0 && tab === "all" ? (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.05 }}
        >
          <EmptyState
            icon={ShieldCheck}
            title="No warranties yet"
            description="Register products and run verifications to build warranty coverage automatically. Expiry alerts keep you ahead of renewals."
            action={
              <>
                <Button variant="outline" onClick={() => navigateTo("registry")}>
                  Register a product
                </Button>
                <Button variant="outline" onClick={seedDemo} disabled={seeding}>
                  {seeding ? "Loading…" : "Load Demo Data"}
                </Button>
              </>
            }
          />
        </motion.div>
      ) : (data ?? []).length === 0 && tab !== "all" ? (
        <Card className="rounded-xl">
          <CardContent className="p-6 text-center text-sm text-muted-foreground">
            No warranties match this view.
          </CardContent>
        </Card>
      ) : (
        <div className="max-h-[32rem] space-y-3 overflow-y-auto scrollbar-thin pr-1">
          {(warranties ?? []).map((w, i) => (
            <motion.div
              key={w.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: Math.min(i * 0.03, 0.3) }}
            >
              <WarrantyCard warranty={w} />
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
