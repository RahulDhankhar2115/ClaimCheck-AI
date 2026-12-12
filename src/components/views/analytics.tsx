"use client";

import { useEffect, useMemo, useState } from "react";
import { motion, type Variants } from "framer-motion";
import { format, subDays } from "date-fns";
import { toast } from "sonner";
import {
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
  ChartNoAxesColumn,
  Download,
  FileDown,
  FileSearch,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  TriangleAlert,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import { apiPost } from "@/lib/api-client";
import { navigateTo } from "@/lib/hash-router";
import { useApi } from "@/hooks/use-api";
import type { AnalyticsData } from "@/lib/types";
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

const WARRANTY_COLORS: Record<string, string> = {
  active: "var(--chart-3)",
  expired: "var(--chart-5)",
  not_started: "var(--chart-2)",
  unknown: "var(--muted-foreground)",
};

const warrantyColor = (key: string): string =>
  WARRANTY_COLORS[key] ?? "var(--chart-1)";

const volumeLegend = [
  { label: "Verified", color: "var(--chart-3)" },
  { label: "Manual Review", color: "var(--chart-4)" },
  { label: "Flagged", color: "var(--chart-5)" },
];

const stagger: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05 } },
};

const fadeUp: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.3, ease: "easeOut" } },
};

const clamp01 = (rate: number): number =>
  Number.isFinite(rate) ? Math.min(Math.max(rate, 0), 1) : 0;

function fmtDate(iso: string, pattern: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : format(d, pattern);
}

/* ------------------------------------------------------------------ */
/* Range presets                                                        */
/* ------------------------------------------------------------------ */

type PresetId = "last30" | "last90" | "all";

const PRESETS: { id: PresetId; label: string }[] = [
  { id: "last30", label: "Last 30 days" },
  { id: "last90", label: "Last 90 days" },
  { id: "all", label: "All time" },
];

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
  value: string;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
  tint: string;
}) {
  return (
    <Card className="h-full gap-0 p-5 shadow-none">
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

function RateRing({ rate }: { rate: number }) {
  const r = clamp01(rate);
  const radius = 23;
  const circumference = 2 * Math.PI * radius;
  return (
    <div
      className="relative flex size-14 shrink-0 items-center justify-center"
      aria-hidden="true"
    >
      <svg viewBox="0 0 56 56" className="size-14 -rotate-90">
        <circle
          cx="28"
          cy="28"
          r={radius}
          fill="none"
          stroke="var(--border)"
          strokeWidth="5"
        />
        <circle
          cx="28"
          cy="28"
          r={radius}
          fill="none"
          stroke="var(--chart-3)"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - r)}
        />
      </svg>
      <span className="absolute text-xs font-semibold tabular-nums text-foreground">
        {Math.round(r * 100)}%
      </span>
    </div>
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

function ErrorPanel({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <Card className="items-center gap-4 p-8 text-center shadow-none">
      <div className="flex size-12 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
        <TriangleAlert className="size-6" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <p className="font-display text-base font-semibold text-foreground">
          Could not load analytics
        </p>
        <p className="max-w-md text-sm text-muted-foreground">{message}</p>
      </div>
      <Button variant="outline" onClick={onRetry} className="h-10">
        <ChartNoAxesColumn className="size-4" aria-hidden="true" /> Try Again
      </Button>
    </Card>
  );
}

function AnalyticsSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading analytics">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-36" />
          <Skeleton className="h-4 w-48" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-10 w-32 rounded-md" />
          <Skeleton className="h-10 w-32 rounded-md" />
        </div>
      </div>
      <Skeleton className="h-[86px] rounded-xl" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-[118px] rounded-xl" />
        ))}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-[330px] rounded-xl" />
        ))}
        <Skeleton className="h-[330px] rounded-xl xl:col-span-2" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Demo data seeding + export helpers                                   */
/* ------------------------------------------------------------------ */

function useDemoSeed(refresh: () => void) {
  const [seeding, setSeeding] = useState(false);
  const seed = async () => {
    if (seeding) return;
    setSeeding(true);
    try {
      await apiPost("/api/demo/seed");
      toast.success("Demo data loaded");
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load demo data");
    } finally {
      setSeeding(false);
    }
  };
  return { seeding, seed };
}

function downloadBlob(content: string, filename: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvEscape(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/* ------------------------------------------------------------------ */
/* Analytics view                                                       */
/* ------------------------------------------------------------------ */

export function AnalyticsView() {
  const [preset, setPreset] = useState<PresetId | null>("all");
  const [from, setFrom] = useState<string | undefined>(undefined);
  const [to, setTo] = useState<string | undefined>(undefined);

  const path = useMemo(() => {
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    const qs = params.toString();
    return qs ? `/api/dashboard/analytics?${qs}` : "/api/dashboard/analytics";
  }, [from, to]);

  const { data, error, loading, refresh } = useApi<AnalyticsData>(path);
  const { seeding, seed } = useDemoSeed(refresh);

  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

  const applyPreset = (id: PresetId) => {
    if (id === "all") {
      setFrom(undefined);
      setTo(undefined);
    } else {
      const now = new Date();
      setFrom(format(subDays(now, id === "last30" ? 30 : 90), "yyyy-MM-dd"));
      setTo(format(now, "yyyy-MM-dd"));
    }
    setPreset(id);
  };

  const exportJson = () => {
    if (!data) return;
    const stamp = format(new Date(), "yyyy-MM-dd");
    downloadBlob(
      JSON.stringify(data, null, 2),
      `claimcheck-analytics-${stamp}.json`,
      "application/json"
    );
    toast.success("Analytics exported as JSON");
  };

  const exportCsv = () => {
    if (!data) return;
    const stamp = format(new Date(), "yyyy-MM-dd");
    const lines: string[][] = [
      ["ClaimCheck AI — Analytics export"],
      ["Generated", format(new Date(), "yyyy-MM-dd HH:mm")],
      ["Range from", data.dateRange.from ?? "all time"],
      ["Range to", data.dateRange.to ?? "all time"],
      [],
      ["KPIs"],
      ["Metric", "Value"],
      [
        "Verification success rate",
        `${Math.round(clamp01(data.successRate) * 100)}%`,
      ],
      ["Flagged rate", `${Math.round(clamp01(data.flaggedRate) * 100)}%`],
      [
        "Manual review rate",
        `${Math.round(clamp01(data.manualReviewRate) * 100)}%`,
      ],
      ["Total verifications", String(data.total)],
      [],
      ["Monthly volume"],
      ["Month", "Total", "Verified", "Flagged", "Manual review"],
    ];
    for (const m of data.monthlyVolume) {
      lines.push([
        m.month,
        String(m.total),
        String(m.verified),
        String(m.flagged),
        String(m.manual),
      ]);
    }
    lines.push([], ["Common inconsistencies"], ["Check", "Count"]);
    for (const c of [...data.commonInconsistencies].sort(
      (a, b) => b.count - a.count
    )) {
      lines.push([c.check, String(c.count)]);
    }
    const csv = lines.map((row) => row.map(csvEscape).join(",")).join("\n");
    downloadBlob(
      csv,
      `claimcheck-analytics-${stamp}.csv`,
      "text/csv;charset=utf-8"
    );
    toast.success("Analytics exported as CSV");
  };

  if (loading) return <AnalyticsSkeleton />;

  if (error && !data) return <ErrorPanel message={error} onRetry={refresh} />;

  if (!data) return <AnalyticsSkeleton />;

  if (data.isEmpty) {
    return (
      <EmptyState
        icon={ChartNoAxesColumn}
        title="No analytics data yet"
        description="Widen the selected date range, load the demo dataset, or run a new verification to unlock trends, warranty status and OCR quality insights."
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
              ) : null}
              {seeding ? "Loading demo data" : "Load Demo Data"}
            </Button>
          </>
        }
      />
    );
  }

  /* ----- Derived values ----- */
  const successPct = Math.round(clamp01(data.successRate) * 100);
  const flaggedPct = Math.round(clamp01(data.flaggedRate) * 100);
  const manualPct = Math.round(clamp01(data.manualReviewRate) * 100);

  const rangeLabel =
    from && to
      ? `${fmtDate(from, "d MMM yyyy")} — ${fmtDate(to, "d MMM yyyy")}`
      : from
        ? `Since ${fmtDate(from, "d MMM yyyy")}`
        : to
          ? `Until ${fmtDate(to, "d MMM yyyy")}`
          : "All time";
  const totalSub = from || to ? "in selected range" : "across all time";

  const hasVolume = data.monthlyVolume.length > 0;

  const warrantyEntries = data.warrantyDistribution;
  const warrantyTotal = warrantyEntries.reduce((s, w) => s + w.value, 0);
  const hasWarranty = warrantyEntries.length > 0 && warrantyTotal > 0;

  const hasCategories = data.categoryDistribution.length > 0;

  const inconsistencies = [...data.commonInconsistencies].sort(
    (a, b) => b.count - a.count
  );

  const ocrData = [
    { key: "excellent", name: "Excellent", value: data.ocrQuality.excellent, fill: "var(--success)" },
    { key: "good", name: "Good", value: data.ocrQuality.good, fill: "var(--chart-1)" },
    { key: "fair", name: "Fair", value: data.ocrQuality.fair, fill: "var(--chart-4)" },
    { key: "poor", name: "Poor", value: data.ocrQuality.poor, fill: "var(--chart-5)" },
    { key: "none", name: "No OCR", value: data.ocrQuality.none, fill: "var(--muted-foreground)" },
  ];
  const ocrTotal = ocrData.reduce((s, q) => s + q.value, 0);
  const hasOcr = ocrTotal > 0;

  return (
    <div className="space-y-6">
      {/* Header + exports */}
      <section
        className="flex flex-wrap items-end justify-between gap-4"
        aria-labelledby="analytics-heading"
      >
        <div>
          <h1
            id="analytics-heading"
            className="font-display text-2xl font-semibold tracking-tight text-foreground"
          >
            Analytics
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{rangeLabel}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={exportJson}
            className="h-10"
            aria-label="Export analytics as JSON"
          >
            <Download className="size-4" aria-hidden="true" />
            Export JSON
          </Button>
          <Button
            variant="outline"
            onClick={exportCsv}
            className="h-10"
            aria-label="Export analytics as CSV"
          >
            <FileDown className="size-4" aria-hidden="true" />
            Export CSV
          </Button>
        </div>
      </section>

      {/* Date range controls */}
      <Card className="gap-0 p-4 shadow-none">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Date range presets"
          >
            <span className="mr-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Range
            </span>
            {PRESETS.map((p) => (
              <Button
                key={p.id}
                variant={preset === p.id ? "default" : "outline"}
                size="sm"
                className="h-9"
                aria-pressed={preset === p.id}
                onClick={() => applyPreset(p.id)}
              >
                {p.label}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <Label
                htmlFor="analytics-from"
                className="text-xs text-muted-foreground"
              >
                From
              </Label>
              <Input
                id="analytics-from"
                type="date"
                className="h-9 w-full sm:w-[160px]"
                value={from ?? ""}
                onChange={(e) => {
                  setFrom(e.target.value || undefined);
                  setPreset(null);
                }}
                aria-label="Range start date"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label
                htmlFor="analytics-to"
                className="text-xs text-muted-foreground"
              >
                To
              </Label>
              <Input
                id="analytics-to"
                type="date"
                className="h-9 w-full sm:w-[160px]"
                value={to ?? ""}
                onChange={(e) => {
                  setTo(e.target.value || undefined);
                  setPreset(null);
                }}
                aria-label="Range end date"
              />
            </div>
          </div>
        </div>
      </Card>

      {/* KPI row */}
      <motion.section
        variants={stagger}
        initial="hidden"
        animate="show"
        className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:grid-cols-4"
        aria-label="Analytics key metrics"
      >
        <motion.div variants={fadeUp} className="min-w-0">
          <Card className="h-full gap-0 p-5 shadow-none">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Success Rate
                </p>
                <p className="mt-2 font-display text-2xl font-bold tabular-nums text-foreground">
                  {successPct}%
                </p>
                <p className="mt-3 text-xs text-muted-foreground">
                  verifications passed all checks
                </p>
              </div>
              <RateRing rate={clamp01(data.successRate)} />
            </div>
          </Card>
        </motion.div>
        <motion.div variants={fadeUp} className="min-w-0">
          <StatCard
            label="Flagged Rate"
            value={`${flaggedPct}%`}
            sub="flagged for inconsistencies"
            icon={ShieldAlert}
            tint="bg-warning/10 text-warning"
          />
        </motion.div>
        <motion.div variants={fadeUp} className="min-w-0">
          <StatCard
            label="Manual Review Rate"
            value={`${manualPct}%`}
            sub="required human review"
            icon={ShieldQuestion}
            tint="bg-muted/40 text-muted-foreground"
          />
        </motion.div>
        <motion.div variants={fadeUp} className="min-w-0">
          <StatCard
            label="Total Verifications"
            value={data.total.toLocaleString()}
            sub={totalSub}
            icon={FileSearch}
            tint="bg-primary/10 text-primary"
          />
        </motion.div>
      </motion.section>

      {/* Charts */}
      <motion.section
        variants={stagger}
        initial="hidden"
        animate="show"
        className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
        aria-label="Analytics charts"
      >
        {/* Monthly volume */}
        <motion.div variants={fadeUp} className="min-w-0">
          <ChartCard
            title="Monthly Volume"
            description="Verifications per month by status"
            legend={volumeLegend.map((l) => (
              <LegendDot key={l.label} label={l.label} color={l.color} />
            ))}
          >
            {hasVolume ? (
              <div
                role="img"
                aria-label="Stacked bar chart of monthly verification volume by status"
              >
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart
                    data={data.monthlyVolume}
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
                      cursor={{ fill: "var(--muted)", opacity: 0.5 }}
                    />
                    <Bar
                      dataKey="verified"
                      name="Verified"
                      stackId="volume"
                      fill="var(--chart-3)"
                      maxBarSize={28}
                    />
                    <Bar
                      dataKey="manual"
                      name="Manual Review"
                      stackId="volume"
                      fill="var(--chart-4)"
                      maxBarSize={28}
                    />
                    <Bar
                      dataKey="flagged"
                      name="Flagged"
                      stackId="volume"
                      fill="var(--chart-5)"
                      maxBarSize={28}
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <ChartHint />
            )}
          </ChartCard>
        </motion.div>

        {/* Warranty status donut */}
        <motion.div variants={fadeUp} className="min-w-0">
          <ChartCard
            title="Warranty Status"
            description="Warranties by current status"
          >
            {hasWarranty ? (
              <div className="flex flex-col items-center gap-6 lg:flex-row lg:items-center">
                <div
                  className="relative mx-auto h-[240px] w-full max-w-[280px] lg:mx-0 lg:flex-1"
                  role="img"
                  aria-label="Donut chart of warranty status distribution"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={warrantyEntries}
                        dataKey="value"
                        nameKey="name"
                        innerRadius="62%"
                        outerRadius="88%"
                        paddingAngle={3}
                      >
                        {warrantyEntries.map((entry, i) => (
                          <Cell
                            key={`${entry.key}-${i}`}
                            fill={warrantyColor(entry.key)}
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
                      {warrantyTotal.toLocaleString()}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Warranties
                    </span>
                  </div>
                </div>
                <ul className="w-full space-y-2.5 lg:w-48">
                  {warrantyEntries.map((entry, i) => (
                    <li
                      key={`${entry.key}-${i}`}
                      className="flex items-center justify-between gap-3 text-sm"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: warrantyColor(entry.key) }}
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

        {/* Category distribution */}
        <motion.div variants={fadeUp} className="min-w-0">
          <ChartCard
            title="Category Distribution"
            description="Products by category"
          >
            {hasCategories ? (
              <div
                role="img"
                aria-label="Bar chart of verification volume by product category"
              >
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart
                    data={data.categoryDistribution}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--border)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="name"
                      tick={axisTick}
                      tickLine={false}
                      axisLine={false}
                      interval={0}
                      tickFormatter={(v: string) =>
                        v.length > 10 ? `${v.slice(0, 9)}…` : v
                      }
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
                      cursor={{ fill: "var(--muted)", opacity: 0.5 }}
                    />
                    <Bar
                      dataKey="value"
                      name="Products"
                      fill="var(--chart-1)"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={32}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <ChartHint />
            )}
          </ChartCard>
        </motion.div>

        {/* Common inconsistencies */}
        <motion.div variants={fadeUp} className="min-w-0">
          <ChartCard
            title="Common Inconsistencies"
            description="Checks that failed most often"
          >
            {inconsistencies.length > 0 ? (
              <div
                role="img"
                aria-label="Horizontal bar chart of most common inconsistencies"
              >
                <ResponsiveContainer
                  width="100%"
                  height={Math.max(180, inconsistencies.length * 40 + 24)}
                >
                  <BarChart
                    data={inconsistencies}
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
                      dataKey="check"
                      width={180}
                      tick={axisTick}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v: string) =>
                        v.length > 24 ? `${v.slice(0, 23)}…` : v
                      }
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      itemStyle={{ color: "var(--foreground)" }}
                      cursor={{ fill: "var(--muted)", opacity: 0.5 }}
                    />
                    <Bar
                      dataKey="count"
                      name="Occurrences"
                      fill="var(--chart-2)"
                      radius={[0, 6, 6, 0]}
                      maxBarSize={16}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="flex h-[140px] items-center justify-center gap-2.5 rounded-lg border border-dashed border-border bg-muted/30 text-sm text-muted-foreground">
                <ShieldCheck
                  className="size-4 shrink-0 text-success"
                  aria-hidden="true"
                />
                No inconsistencies recorded — healthy data
              </div>
            )}
          </ChartCard>
        </motion.div>

        {/* OCR quality distribution */}
        <motion.div variants={fadeUp} className="xl:col-span-2">
          <ChartCard
            title="OCR Quality Distribution"
            description="OCR confidence levels across verifications"
          >
            {hasOcr ? (
              <div className="flex flex-col items-center gap-6 lg:flex-row lg:items-center">
                <div
                  className="relative mx-auto h-[240px] w-full max-w-[300px] lg:mx-0 lg:flex-1"
                  role="img"
                  aria-label="Donut chart of OCR quality distribution"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={ocrData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius="62%"
                        outerRadius="88%"
                        paddingAngle={3}
                      >
                        {ocrData.map((entry) => (
                          <Cell
                            key={entry.key}
                            fill={entry.fill}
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
                      {ocrTotal.toLocaleString()}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Documents
                    </span>
                  </div>
                </div>
                <ul className="grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2 lg:w-[360px] lg:grid-cols-1">
                  {ocrData.map((entry) => (
                    <li
                      key={entry.key}
                      className="flex items-center justify-between gap-3 text-sm"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: entry.fill }}
                          aria-hidden="true"
                        />
                        <span className="truncate text-muted-foreground">
                          {entry.name}
                        </span>
                      </span>
                      <span className="flex items-baseline gap-2">
                        <span className="font-medium tabular-nums text-foreground">
                          {entry.value.toLocaleString()}
                        </span>
                        <span className="text-xs tabular-nums text-muted-foreground">
                          {ocrTotal > 0
                            ? `${Math.round((entry.value / ocrTotal) * 100)}%`
                            : "0%"}
                        </span>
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
      </motion.section>
    </div>
  );
}
