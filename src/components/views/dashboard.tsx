"use client";

import { useEffect, useRef, useState } from "react";
import {
  animate,
  motion,
  useInView,
  useReducedMotion,
  type Variants,
} from "framer-motion";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  ArrowRight,
  BadgeCheck,
  FileSearch,
  History,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  ShieldQuestion,
  Timer,
  TriangleAlert,
  Wand2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import {
  DemoBadge,
  VerificationBadge,
  WarrantyBadge,
} from "@/components/shared/status-badge";
import { apiPost } from "@/lib/api-client";
import { navigateTo } from "@/lib/hash-router";
import { useApi } from "@/hooks/use-api";
import {
  PRODUCT_CATEGORIES,
  type DashboardSummary,
  type DemoSeedResult,
  type HistoryRow,
  type WarrantyDTO,
  type WarrantyStatus,
} from "@/lib/types";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Shared styling constants                                             */
/* ------------------------------------------------------------------ */

const tooltipStyle = {
  background: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: 10,
  color: "var(--foreground)",
  fontSize: 12,
} as const;

const axisTick = { fill: "var(--muted-foreground)", fontSize: 11 } as const;

const STATUS_COLORS: Record<string, string> = {
  verified: "var(--chart-3)",
  flagged: "var(--chart-5)",
  manual_review: "var(--chart-4)",
};

const statusColor = (key: string): string =>
  STATUS_COLORS[key] ?? "var(--chart-1)";

const trendLegend = [
  { label: "Verified", color: "var(--chart-3)" },
  { label: "Manual Review", color: "var(--chart-4)" },
  { label: "Flagged", color: "var(--chart-5)" },
];

const stagger: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06 } },
};

const fadeUp: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.3, ease: "easeOut" } },
};

/** Spring hover lift shared by KPI and chart cards. */
const hoverLift = {
  y: -3,
  transition: { type: "spring", stiffness: 320, damping: 26 } as const,
};

/** Indian-locale formatter used by every animated KPI number. */
const numberFormatter = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});

const RING_RADIUS = 52;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function fmtDate(iso: string, pattern: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : format(d, pattern);
}

function ocrPercent(conf: number | null): number | null {
  return conf === null ? null : Math.round(conf * 100);
}

function clampPct(v: number): number {
  return Math.min(100, Math.max(0, v));
}

/** Normalizes the recomputed warranty status string to the badge union. */
function toWarrantyStatus(s: string): WarrantyStatus {
  if (s === "active" || s === "expired" || s === "not_started") return s;
  if (s === "upcoming") return "not_started";
  return "unknown";
}

/* ------------------------------------------------------------------ */
/* Animated count-up number                                              */
/* ------------------------------------------------------------------ */

function AnimatedNumber({
  value,
  suffix,
  duration = 0.7,
  className,
}: {
  value: number;
  suffix?: string;
  duration?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduceMotion = useReducedMotion();
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (!inView || reduceMotion) return;
    const controls = animate(0, value, {
      duration,
      ease: "easeOut",
      onUpdate: (latest: number) => setDisplay(latest),
    });
    return () => controls.stop();
  }, [inView, value, duration, reduceMotion]);

  // Reduced-motion users get the final value directly (no count-up).
  const shown = reduceMotion ? value : display;

  return (
    <span ref={ref} className={className}>
      {numberFormatter.format(shown)}
      {suffix}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Small building blocks                                                */
/* ------------------------------------------------------------------ */

function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  tint,
}: {
  label: string;
  value: React.ReactNode;
  sub: React.ReactNode;
  icon: React.ComponentType<{ className?: string }>;
  tint: string;
}) {
  return (
    <Card className="flex h-full flex-col justify-center gap-0 p-5 shadow-none">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {label}
          </p>
          <p className="mt-2 font-display text-2xl font-bold tabular-nums text-foreground">
            {value}
          </p>
        </div>
        <div
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-lg",
            tint
          )}
        >
          <Icon className="size-5" aria-hidden="true" />
        </div>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{sub}</p>
    </Card>
  );
}

function ChartCard({
  title,
  description,
  legend,
  children,
  className,
}: {
  title: string;
  description?: string;
  legend?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("h-full gap-0 p-5 shadow-none", className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h3 className="font-display text-base font-semibold text-foreground">
            {title}
          </h3>
          {description ? (
            <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {legend ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {legend}
          </div>
        ) : null}
      </div>
      <div className="mt-4">{children}</div>
    </Card>
  );
}

function LegendDot({ label, color }: { label: string; color: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span
        className="size-2 rounded-full"
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />
      {label}
    </span>
  );
}

function ChartHint() {
  return (
    <div className="flex h-[240px] items-center justify-center rounded-lg border border-dashed border-border bg-muted/30">
      <p className="text-sm text-muted-foreground">No data yet</p>
    </div>
  );
}

function ErrorPanel({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Card className="items-center gap-4 p-8 text-center shadow-none">
      <div className="flex size-12 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
        <TriangleAlert className="size-6" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <p className="font-display text-base font-semibold text-foreground">
          Could not load the dashboard
        </p>
        <p className="max-w-md text-sm text-muted-foreground">{message}</p>
      </div>
      <Button variant="outline" onClick={onRetry} className="h-10">
        <RefreshCw className="size-4" aria-hidden="true" /> Try Again
      </Button>
    </Card>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-28" />
        </div>
        <Skeleton className="size-10 rounded-md" />
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-10 w-44 rounded-md" />
        <Skeleton className="h-10 w-36 rounded-md" />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-[118px] rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-[190px] rounded-xl" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Skeleton className="h-[330px] rounded-xl" />
        <Skeleton className="h-[330px] rounded-xl" />
      </div>
      <Skeleton className="h-[260px] rounded-xl" />
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Warranty health score card                                            */
/* ------------------------------------------------------------------ */

function HealthScoreCard({ summary }: { summary: DashboardSummary }) {
  const reduceMotion = useReducedMotion();

  const totalWarranties = summary.activeWarranties + summary.expiredWarranties;
  const rawScore =
    totalWarranties > 0
      ? ((summary.activeWarranties - summary.expiringSoon * 0.3) /
          totalWarranties) *
        100
      : null;
  const score = rawScore === null ? null : Math.round(clampPct(rawScore));

  const label =
    score === null
      ? null
      : score >= 80
        ? "Excellent"
        : score >= 60
          ? "Good"
          : "Needs attention";
  const ringStroke =
    score === null
      ? "var(--muted)"
      : score >= 80
        ? "var(--success)"
        : score >= 60
          ? "var(--warning)"
          : "var(--destructive)";
  const labelClass =
    score === null
      ? "text-muted-foreground"
      : score >= 80
        ? "text-success"
        : score >= 60
          ? "text-warning"
          : "text-destructive";

  return (
    <Card className="h-full gap-0 p-5 shadow-none">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: "easeOut", delay: 0.08 }}
        className="flex h-full flex-col"
      >
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Warranty Health Score
          </p>
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Activity className="size-5" aria-hidden="true" />
          </div>
        </div>

        {score === null || label === null ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center">
            <ShieldOff className="size-7 text-muted-foreground" aria-hidden="true" />
            <p className="font-display text-base font-semibold text-foreground">
              No warranties yet
            </p>
            <p className="max-w-[240px] text-xs text-muted-foreground">
              Register products with warranty terms to unlock coverage health.
            </p>
          </div>
        ) : (
          <>
            <div className="relative mx-auto mt-3 aspect-square w-full max-w-[160px]">
              <svg
                viewBox="0 0 120 120"
                className="h-full w-full"
                role="img"
                aria-label={`Warranty health score ${score} out of 100 (${label})`}
              >
                <g transform="rotate(-90 60 60)">
                  <circle
                    cx="60"
                    cy="60"
                    r={RING_RADIUS}
                    fill="none"
                    stroke="var(--muted)"
                    strokeWidth="10"
                  />
                  <motion.circle
                    cx="60"
                    cy="60"
                    r={RING_RADIUS}
                    fill="none"
                    stroke={ringStroke}
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    initial={{ strokeDashoffset: RING_CIRCUMFERENCE }}
                    animate={{
                      strokeDashoffset: RING_CIRCUMFERENCE * (1 - score / 100),
                    }}
                    transition={{
                      duration: reduceMotion ? 0 : 1,
                      ease: "easeOut",
                      delay: 0.2,
                    }}
                  />
                </g>
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-display text-3xl font-bold tabular-nums text-foreground">
                  <AnimatedNumber value={score} suffix="%" />
                </span>
                <span className={cn("mt-0.5 text-xs font-medium", labelClass)}>
                  {label}
                </span>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="size-2 rounded-full bg-success"
                  aria-hidden="true"
                />
                {summary.activeWarranties} active
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="size-2 rounded-full bg-warning"
                  aria-hidden="true"
                />
                {summary.expiringSoon} expiring soon
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="size-2 rounded-full bg-muted-foreground"
                  aria-hidden="true"
                />
                {summary.expiredWarranties} expired
              </span>
            </div>
          </>
        )}
      </motion.div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Upcoming warranty expiries strip                                      */
/* ------------------------------------------------------------------ */

function ExpiryTile({ warranty, index }: { warranty: WarrantyDTO; index: number }) {
  const reduceMotion = useReducedMotion();
  const start = new Date(warranty.startDate);
  const end = new Date(warranty.endDate);
  const spanMs = end.getTime() - start.getTime();
  const elapsed = spanMs > 0 ? ((Date.now() - start.getTime()) / spanMs) * 100 : 100;
  const pct = clampPct(elapsed);
  const tone: "success" | "warning" | "destructive" =
    pct < 60 ? "success" : pct <= 90 ? "warning" : "destructive";
  const barColor = `var(--${tone})`;
  const textClass =
    tone === "success"
      ? "text-success"
      : tone === "warning"
        ? "text-warning"
        : "text-destructive";
  const days = warranty.daysRemaining;
  const daysLabel =
    days > 0
      ? `in ${days} day${days === 1 ? "" : "s"}`
      : days === 0
        ? "expires today"
        : "expired";

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: "easeOut", delay: 0.08 + index * 0.05 }}
      className="min-w-[200px] snap-start rounded-lg border border-border bg-muted/20 p-3 xl:min-w-0"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
          {warranty.productName}
        </span>
        <WarrantyBadge
          status={toWarrantyStatus(warranty.status)}
          className="shrink-0"
        />
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 text-xs">
        <span className="whitespace-nowrap text-muted-foreground">
          {fmtDate(warranty.endDate, "d MMM yyyy")}
        </span>
        <span className={cn("whitespace-nowrap font-medium", textClass)}>
          {daysLabel}
        </span>
      </div>
      <div
        className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label={`${warranty.productName} warranty period elapsed`}
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <motion.div
          className="h-full rounded-full"
          style={{ backgroundColor: barColor }}
          initial={{ width: "0%" }}
          animate={{ width: `${Math.round(pct)}%` }}
          transition={{
            duration: reduceMotion ? 0 : 0.7,
            ease: "easeOut",
            delay: 0.15 + index * 0.06,
          }}
        />
      </div>
    </motion.div>
  );
}

function UpcomingExpiriesCard() {
  const { data, loading, error } = useApi<WarrantyDTO[]>(
    "/api/warranties?status=active&sort=expiry-asc"
  );
  const upcoming = (data ?? []).slice(0, 5);
  const isEmptyList = data !== null && upcoming.length === 0;

  return (
    <ChartCard
      title="Upcoming warranty expiries"
      description="Active warranties by nearest end date"
      legend={
        <Button
          variant="outline"
          size="sm"
          className="h-9"
          onClick={() => navigateTo("warranties")}
        >
          <ArrowRight className="size-3.5" aria-hidden="true" />
          View all
        </Button>
      }
    >
      {loading ? (
        <div className="flex gap-3 overflow-hidden pb-1 xl:grid xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-[96px] min-w-[200px] rounded-lg xl:min-w-0" />
          ))}
        </div>
      ) : error ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Could not load upcoming expiries.
        </p>
      ) : isEmptyList ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          No active warranties to track yet.
        </p>
      ) : (
        <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 scrollbar-thin xl:grid xl:grid-cols-5 xl:overflow-visible xl:pb-0">
          {upcoming.map((w, i) => (
            <ExpiryTile key={w.id} warranty={w} index={i} />
          ))}
        </div>
      )}
    </ChartCard>
  );
}

/* ------------------------------------------------------------------ */
/* Demo data seeding                                                    */
/* ------------------------------------------------------------------ */

function useDemoSeed(refresh: () => void) {
  const [seeding, setSeeding] = useState(false);
  const seed = async () => {
    if (seeding) return;
    setSeeding(true);
    try {
      const result = await apiPost<DemoSeedResult>("/api/demo/seed");
      const count = result?.created?.verifications;
      toast.success(
        count ? `Demo data loaded (${count} sample verifications)` : "Demo data loaded"
      );
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load demo data");
    } finally {
      setSeeding(false);
    }
  };
  return { seeding, seed };
}

function useDemoClear(refresh: () => void) {
  const [clearing, setClearing] = useState(false);
  const clear = async () => {
    if (clearing) return;
    setClearing(true);
    try {
      await apiPost("/api/demo/clear");
      toast.success("Demo data cleared");
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to clear demo data");
    } finally {
      setClearing(false);
    }
  };
  return { clearing, clear };
}

/* ------------------------------------------------------------------ */
/* Recent activity row                                                  */
/* ------------------------------------------------------------------ */

function RecentRow({ row }: { row: HistoryRow }) {
  const pct = ocrPercent(row.ocrConfidence);
  const confClass =
    pct === null
      ? "text-muted-foreground"
      : pct >= 70
        ? "text-success"
        : pct >= 50
          ? "text-muted-foreground"
          : "text-warning";

  return (
    <TableRow
      className="cursor-pointer"
      tabIndex={0}
      aria-label={`Open verification history for ${row.productName ?? "product"}`}
      onClick={() => navigateTo("history")}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          navigateTo("history");
        }
      }}
    >
      <TableCell className="py-2.5 pr-4 max-w-[240px]">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate font-medium text-foreground">
              {row.productName ?? "Unknown product"}
            </span>
            {row.isDemo ? <DemoBadge /> : null}
          </div>
          <p className="truncate text-xs text-muted-foreground">
            {row.brand ?? "Unknown brand"}
          </p>
        </div>
      </TableCell>
      <TableCell className="py-2.5">
        <VerificationBadge status={row.overallStatus} />
      </TableCell>
      <TableCell className="hidden py-2.5 md:table-cell">
        <WarrantyBadge status={row.warrantyStatus} />
      </TableCell>
      <TableCell className="hidden py-2.5 sm:table-cell">
        <span className={cn("font-medium tabular-nums", confClass)}>
          {pct === null ? "—" : `${pct}%`}
        </span>
      </TableCell>
      <TableCell className="py-2.5 text-right text-xs whitespace-nowrap text-muted-foreground">
        {fmtDate(row.createdAt, "d MMM yyyy, HH:mm")}
      </TableCell>
    </TableRow>
  );
}

/* ------------------------------------------------------------------ */
/* Dashboard view                                                       */
/* ------------------------------------------------------------------ */

export function DashboardView() {
  const { data, error, loading, refresh } = useApi<DashboardSummary>(
    "/api/dashboard/summary"
  );
  const [refreshTick, setRefreshTick] = useState(0);
  const refreshAll = () => {
    refresh();
    setRefreshTick((t) => t + 1);
  };
  const { seeding, seed } = useDemoSeed(refreshAll);
  const { clearing, clear } = useDemoClear(refreshAll);

  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

  if (loading && !data) return <DashboardSkeleton />;

  if (error && !data) return <ErrorPanel message={error} onRetry={refresh} />;

  if (!data) return <DashboardSkeleton />;

  if (data.isEmpty) {
    return (
      <EmptyState
        icon={FileSearch}
        title="No verification data yet"
        description="Run your first warranty verification to populate this dashboard, or load the demo dataset to explore every insight."
        action={
          <>
            <Button onClick={() => navigateTo("verify")} className="h-10">
              <ShieldCheck className="size-4" aria-hidden="true" />
              New Verification
            </Button>
            <Button
              variant="outline"
              onClick={seed}
              disabled={seeding}
              className="h-10"
            >
              {seeding ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Wand2 className="size-4" aria-hidden="true" />
              )}
              {seeding ? "Loading demo data…" : "Demo data"}
            </Button>
          </>
        }
      />
    );
  }

  /* ----- Derived values ----- */
  const total = Math.max(data.totalVerifications, 0);
  const share = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);
  const verifiedRatePct = Math.round(
    Math.max(0, Math.min(data.successRate, 1)) * 100
  );

  const hasTrend = data.monthlyTrend.length > 0;
  const statusTotal = data.statusDistribution.reduce((s, d) => s + d.value, 0);
  const hasStatus = data.statusDistribution.length > 0 && statusTotal > 0;

  const categories = data.categoryStats.map((c) => ({
    ...c,
    category:
      PRODUCT_CATEGORIES.find((p) => p.value === c.category)?.label ??
      c.category,
  }));
  const hasCategories = categories.length > 0;
  const categoryHeight = Math.max(220, categories.length * 44 + 40);

  return (
    <div className="space-y-6">
      {/* Header */}
      <section
        className="flex flex-wrap items-end justify-between gap-4"
        aria-labelledby="dashboard-heading"
      >
        <div>
          <h1
            id="dashboard-heading"
            className="font-display text-2xl font-semibold tracking-tight text-foreground"
          >
            Overview
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            As of {format(new Date(), "d MMM yyyy")}
          </p>
        </div>
        <Button
          variant="outline"
          size="icon"
          className="size-10"
          aria-label="Refresh dashboard"
          onClick={refresh}
        >
          <RefreshCw
            className={cn("size-4", loading && "animate-spin")}
            aria-hidden="true"
          />
        </Button>
      </section>

      {/* Quick actions */}
      <section className="flex flex-wrap items-center gap-2" aria-label="Quick actions">
        <Button onClick={() => navigateTo("verify")} className="h-10">
          <ShieldCheck className="size-4" aria-hidden="true" />
          New Verification
        </Button>
        <Button
          variant="outline"
          onClick={() => navigateTo("history")}
          className="h-10"
        >
          <History className="size-4" aria-hidden="true" />
          View History
        </Button>
        <Button
          variant="secondary"
          onClick={seed}
          disabled={seeding || clearing}
          className="h-10"
        >
          {seeding ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Wand2 className="size-4" aria-hidden="true" />
          )}
          {seeding ? "Loading demo data…" : "Demo data"}
        </Button>
      </section>

      {data.hasDemoData ? (
        <div className="flex flex-col gap-3 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="text-muted-foreground">
            <span className="font-medium text-foreground">Demo mode:</span> sample products, invoices and verifications are loaded. Clear them anytime without affecting your own records.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={clear}
            disabled={clearing || seeding}
            className="shrink-0"
          >
            {clearing ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : null}
            {clearing ? "Clearing…" : "Clear demo data"}
          </Button>
        </div>
      ) : null}

      {/* KPI cards */}
      <motion.section
        variants={stagger}
        initial="hidden"
        animate="show"
        className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6"
        aria-label="Key metrics"
      >
        <motion.div variants={fadeUp} whileHover={hoverLift} className="min-w-0">
          <HealthScoreCard summary={data} />
        </motion.div>
        <motion.div variants={fadeUp} whileHover={hoverLift} className="min-w-0">
          <StatCard
            label="Total Verifications"
            value={<AnimatedNumber value={total} />}
            sub={
              <>
                <AnimatedNumber value={verifiedRatePct} suffix="%" /> verified
                rate
              </>
            }
            icon={FileSearch}
            tint="bg-primary/10 text-primary"
          />
        </motion.div>
        <motion.div variants={fadeUp} whileHover={hoverLift} className="min-w-0">
          <StatCard
            label="Verified"
            value={<AnimatedNumber value={data.verified} />}
            sub={
              <>
                <AnimatedNumber value={share(data.verified)} suffix="%" /> of all
                checks
              </>
            }
            icon={BadgeCheck}
            tint="bg-success/10 text-success"
          />
        </motion.div>
        <motion.div variants={fadeUp} whileHover={hoverLift} className="min-w-0">
          <StatCard
            label="Flagged"
            value={<AnimatedNumber value={data.flagged} />}
            sub={
              <>
                <AnimatedNumber value={share(data.flagged)} suffix="%" /> of all
                checks
              </>
            }
            icon={ShieldAlert}
            tint="bg-warning/10 text-warning"
          />
        </motion.div>
        <motion.div variants={fadeUp} whileHover={hoverLift} className="min-w-0">
          <StatCard
            label="Manual Reviews"
            value={<AnimatedNumber value={data.manualReview} />}
            sub={
              <>
                <AnimatedNumber value={share(data.manualReview)} suffix="%" /> of
                all checks
              </>
            }
            icon={ShieldQuestion}
            tint="bg-muted/40 text-muted-foreground"
          />
        </motion.div>
        <motion.div variants={fadeUp} whileHover={hoverLift} className="min-w-0">
          <StatCard
            label="Warranties Expiring"
            value={<AnimatedNumber value={data.expiringSoon} />}
            sub="within 30 days"
            icon={Timer}
            tint="bg-primary/10 text-primary"
          />
        </motion.div>
      </motion.section>

      {/* Upcoming warranty expiries */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: "easeOut", delay: 0.1 }}
        whileHover={hoverLift}
        className="min-w-0"
        aria-label="Upcoming warranty expiries"
      >
        <UpcomingExpiriesCard key={refreshTick} />
      </motion.section>

      {/* Charts */}
      <motion.section
        variants={stagger}
        initial="hidden"
        animate="show"
        className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
        aria-label="Dashboard charts"
      >
        {/* Verification trends */}
        <motion.div
          variants={fadeUp}
          whileHover={hoverLift}
          className="min-w-0"
        >
          <ChartCard
            title="Verification Trends"
            description="Monthly verification outcomes"
            legend={trendLegend.map((l) => (
              <LegendDot key={l.label} label={l.label} color={l.color} />
            ))}
          >
            {hasTrend ? (
              <div
                role="img"
                aria-label="Stacked area chart of monthly verification counts by status"
              >
                <ResponsiveContainer width="100%" height={260}>
                  <AreaChart
                    data={data.monthlyTrend}
                    margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--border)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="month"
                      tick={axisTick}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={24}
                    />
                    <YAxis
                      tick={axisTick}
                      tickLine={false}
                      axisLine={false}
                      allowDecimals={false}
                      width={36}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      itemStyle={{ color: "var(--foreground)" }}
                      cursor={{ stroke: "var(--border)" }}
                    />
                    <Area
                      dataKey="verified"
                      name="Verified"
                      type="monotone"
                      stackId="trend"
                      stroke="var(--chart-3)"
                      fill="var(--chart-3)"
                      fillOpacity={0.3}
                      strokeWidth={2}
                    />
                    <Area
                      dataKey="manual"
                      name="Manual Review"
                      type="monotone"
                      stackId="trend"
                      stroke="var(--chart-4)"
                      fill="var(--chart-4)"
                      fillOpacity={0.25}
                      strokeWidth={2}
                    />
                    <Area
                      dataKey="flagged"
                      name="Flagged"
                      type="monotone"
                      stackId="trend"
                      stroke="var(--chart-5)"
                      fill="var(--chart-5)"
                      fillOpacity={0.22}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <ChartHint />
            )}
          </ChartCard>
        </motion.div>

        {/* Status distribution donut */}
        <motion.div
          variants={fadeUp}
          whileHover={hoverLift}
          className="min-w-0"
        >
          <ChartCard
            title="Status Distribution"
            description="Verification results by status"
          >
            {hasStatus ? (
              <div className="flex flex-col items-center gap-6 lg:flex-row lg:items-center">
                <div
                  className="relative mx-auto h-[240px] w-full max-w-[280px] lg:mx-0 lg:flex-1"
                  role="img"
                  aria-label="Donut chart of verification status distribution"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.statusDistribution}
                        dataKey="value"
                        nameKey="name"
                        innerRadius="62%"
                        outerRadius="88%"
                        paddingAngle={3}
                      >
                        {data.statusDistribution.map((entry, i) => (
                          <Cell
                            key={`${entry.key}-${i}`}
                            fill={statusColor(entry.key)}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={tooltipStyle}
                        itemStyle={{ color: "var(--foreground)" }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="font-display text-2xl font-bold tabular-nums text-foreground">
                      <AnimatedNumber value={total} />
                    </span>
                    <span className="text-xs text-muted-foreground">Total</span>
                  </div>
                </div>
                <ul className="w-full space-y-2.5 lg:w-48">
                  {data.statusDistribution.map((entry, i) => (
                    <li
                      key={`${entry.key}-${i}`}
                      className="flex items-center justify-between gap-3 text-sm"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: statusColor(entry.key) }}
                          aria-hidden="true"
                        />
                        <span className="truncate text-muted-foreground">
                          {entry.name}
                        </span>
                      </span>
                      <span className="font-medium tabular-nums text-foreground">
                        {entry.value.toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <ChartHint />
            )}
          </ChartCard>
        </motion.div>

        {/* Product categories */}
        <motion.div
          variants={fadeUp}
          whileHover={hoverLift}
          className="xl:col-span-2"
        >
          <ChartCard
            title="Product Categories"
            description="Verified products by category"
          >
            {hasCategories ? (
              <div
                role="img"
                aria-label="Horizontal bar chart of product counts per category"
              >
                <ResponsiveContainer width="100%" height={categoryHeight}>
                  <BarChart
                    data={categories}
                    layout="vertical"
                    margin={{ top: 4, right: 16, bottom: 4, left: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--border)"
                      horizontal={false}
                    />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tick={axisTick}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="category"
                      width={130}
                      tick={axisTick}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v: string) =>
                        v.length > 18 ? `${v.slice(0, 17)}…` : v
                      }
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      itemStyle={{ color: "var(--foreground)" }}
                      cursor={{ fill: "var(--muted)", opacity: 0.5 }}
                    />
                    <Bar
                      dataKey="count"
                      name="Products"
                      fill="var(--chart-1)"
                      radius={[0, 6, 6, 0]}
                      maxBarSize={18}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <ChartHint />
            )}
          </ChartCard>
        </motion.div>

        {/* Recent activity */}
        <motion.div
          variants={fadeUp}
          whileHover={hoverLift}
          className="xl:col-span-2"
        >
          <Card className="h-full gap-0 p-5 shadow-none">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display text-base font-semibold text-foreground">
                  Recent Activity
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Latest verification results
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-9"
                onClick={() => navigateTo("history")}
              >
                <History className="size-3.5" aria-hidden="true" />
                View all
              </Button>
            </div>
            <div className="mt-4 max-h-96 overflow-y-auto scrollbar-thin">
              {data.recent.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No recent activity yet
                </p>
              ) : (
                <Table aria-label="Recent verification activity">
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="text-xs uppercase tracking-wide text-muted-foreground">
                        Product
                      </TableHead>
                      <TableHead className="text-xs uppercase tracking-wide text-muted-foreground">
                        Result
                      </TableHead>
                      <TableHead className="hidden text-xs uppercase tracking-wide text-muted-foreground md:table-cell">
                        Warranty
                      </TableHead>
                      <TableHead className="hidden text-xs uppercase tracking-wide text-muted-foreground sm:table-cell">
                        OCR Confidence
                      </TableHead>
                      <TableHead className="text-right text-xs uppercase tracking-wide text-muted-foreground">
                        Date
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.recent.map((row) => (
                      <RecentRow key={row.id} row={row} />
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>
          </Card>
        </motion.div>
      </motion.section>
    </div>
  );
}
