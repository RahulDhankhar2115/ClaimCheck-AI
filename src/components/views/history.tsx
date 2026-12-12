"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  ClipboardList,
  Eye,
  FileDown,
  Lightbulb,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";

import { apiDelete, apiPost } from "@/lib/api-client";
import { navigateTo } from "@/lib/hash-router";
import { useApi } from "@/hooks/use-api";
import type {
  CheckResult,
  HistoryRow,
  Paged,
  VerificationReport,
} from "@/lib/types";

const RETAILER_LABELS: Record<string, string> = {
  amazon: "Amazon",
  flipkart: "Flipkart",
  myntra: "Myntra",
  ajio: "AJIO",
  zepto: "Zepto",
  blinkit: "Blinkit",
  bigbasket: "BigBasket",
  "swiggy-instamart": "Swiggy Instamart",
  jiomart: "JioMart",
  croma: "Croma",
  "reliance-digital": "Reliance Digital",
  meesho: "Meesho",
  tatacliq: "Tata CLiQ",
  snapdeal: "Snapdeal",
};
import {
  DemoBadge,
  EligibilityBadge,
  ResultPill,
  VerificationBadge,
  WarrantyBadge,
} from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const PAGE_SIZE = 8;

const STATUS_OPTIONS = [
  { value: "verified", label: "Verified" },
  { value: "flagged", label: "Flagged" },
  { value: "manual_review", label: "Manual Review" },
];

const SORT_OPTIONS = [
  { value: "recent", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "ocr-desc", label: "Highest OCR confidence" },
  { value: "ocr-asc", label: "Lowest OCR confidence" },
];

function toDate(iso?: string | null): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function fmt(iso?: string | null, pattern = "d MMM yyyy"): string {
  const d = toDate(iso);
  return d ? format(d, pattern) : "—";
}

function ocrPercent(conf: number | null | undefined): number | null {
  if (conf === null || conf === undefined) return null;
  return Math.round(conf * 100);
}

function OcrText({ conf }: { conf: number | null | undefined }) {
  const pct = ocrPercent(conf);
  if (pct === null) return <span className="text-muted-foreground">—</span>;
  const cls =
    pct >= 70 ? "text-success" : pct >= 50 ? "text-muted-foreground" : "text-warning";
  return <span className={`font-medium tabular-nums ${cls}`}>{pct}%</span>;
}

function pageTokens(current: number, totalPages: number): (number | "ellipsis")[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const keep = new Set<number>([1, totalPages]);
  for (let p = current - 1; p <= current + 1; p++) {
    if (p >= 1 && p <= totalPages) keep.add(p);
  }
  const sorted = [...keep].sort((a, b) => a - b);
  const out: (number | "ellipsis")[] = [];
  let prev = 0;
  for (const p of sorted) {
    if (p - prev > 1) out.push("ellipsis");
    out.push(p);
    prev = p;
  }
  return out;
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : "Request failed";
}

function HistorySkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row">
        <Skeleton className="h-9 w-full sm:max-w-xs" />
        <Skeleton className="h-9 w-full sm:w-44" />
        <Skeleton className="h-9 w-full sm:w-52" />
      </div>
      <Card className="rounded-xl">
        <CardContent className="p-0">
          <div className="space-y-1 p-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 border-b border-border py-3 last:border-0">
                <Skeleton className="h-4 w-16 shrink-0" />
                <Skeleton className="h-8 w-40 max-w-full flex-1" />
                <Skeleton className="hidden h-5 w-24 md:block" />
                <Skeleton className="hidden h-5 w-20 sm:block" />
                <Skeleton className="h-5 w-20" />
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-9 w-20" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function StatTile({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-muted/30 p-3">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-medium tabular-nums">{value}</p>
    </div>
  );
}

function Chip({
  className,
  children,
}: {
  className: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${className}`}
    >
      {children}
    </span>
  );
}

function CheckCard({ check }: { check: CheckResult }) {
  return (
    <div className="rounded-lg border border-border bg-card p-3.5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium leading-snug">{check.name}</p>
        <ResultPill result={check.result} className="shrink-0" />
      </div>
      <div className="mt-2 grid gap-1 font-mono text-xs">
        <p className="break-all">
          <span className="text-muted-foreground">Expected:</span>{" "}
          <span className="text-foreground">{check.expected ?? "—"}</span>
        </p>
        <p className="break-all">
          <span className="text-muted-foreground">Extracted:</span>{" "}
          <span className="text-foreground">{check.extracted ?? "—"}</span>
        </p>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{check.explanation}</p>
      {check.confidence !== null && check.confidence !== undefined && (
        <p className="mt-1 text-xs text-muted-foreground tabular-nums">
          Confidence: {Math.round(check.confidence * 100)}%
        </p>
      )}
    </div>
  );
}

function ReportBody({ report }: { report: VerificationReport }) {
  const w = report.warranty;
  const daysLeft = w.daysRemaining;
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <VerificationBadge status={report.overallStatus} />
        <WarrantyBadge status={w.status} />
        <EligibilityBadge value={w.eligibility} />
        {report.isDemo && <DemoBadge />}
      </div>
      {report.summary && (
        <p className="text-sm text-muted-foreground">{report.summary}</p>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Start" value={fmt(w.startDate)} />
        <StatTile label="End" value={fmt(w.endDate)} />
        <StatTile
          label="Duration"
          value={w.durationMonths !== null ? `${w.durationMonths} months` : "—"}
        />
        <StatTile
          label="Days remaining"
          value={
            daysLeft === null || daysLeft === undefined
              ? "—"
              : daysLeft > 0
                ? `${daysLeft} days`
                : "Expired"
          }
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Chip className="border-success/30 bg-success/10 text-success">
            {report.counts.matched} matched
          </Chip>
          <Chip className="border-warning/30 bg-warning/10 text-warning">
            {report.counts.mismatched} mismatched
          </Chip>
          <Chip className="border-warning/30 bg-warning/10 text-warning">
            {report.counts.missing} missing
          </Chip>
          {report.counts.warnings > 0 && (
            <Chip className="border-border bg-muted text-muted-foreground">
              {report.counts.warnings} warnings
            </Chip>
          )}
        </div>
        <p className="text-xs uppercase tracking-wide text-muted-foreground">
          OCR confidence: <OcrText conf={report.ocrConfidence} />
        </p>
      </div>

      <div className="grid gap-3">
        <h3 className="font-display text-base font-semibold">Verification checklist</h3>
        {report.checks.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No individual checks were recorded for this report.
          </p>
        ) : (
          report.checks.map((check) => <CheckCard key={check.id} check={check} />)
        )}
      </div>

      <Alert className="border-primary/30 bg-primary/5">
        <Lightbulb className="text-primary" />
        <AlertTitle>Recommended action</AlertTitle>
        <AlertDescription className="text-foreground">
          {report.recommendedAction}
        </AlertDescription>
      </Alert>
    </div>
  );
}

export function HistoryView() {
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("recent");
  const [page, setPage] = useState(1);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<HistoryRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // Debounced search
  useEffect(() => {
    const t = setTimeout(() => setQuery(searchInput), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Filter changes reset pagination
  useEffect(() => {
    setPage(1);
  }, [query, status, sort]);

  const path = (() => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("query", query.trim());
    if (status) params.set("status", status);
    if (sort) params.set("sort", sort);
    params.set("page", String(page));
    params.set("pageSize", String(PAGE_SIZE));
    return `/api/verification/history?${params.toString()}`;
  })();

  const { data, loading, error, refresh } = useApi<Paged<HistoryRow>>(path);
  const detail = useApi<VerificationReport>(
    selectedId ? `/api/verification/${selectedId}` : null
  );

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

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await apiDelete(`/api/verification/${deleting.id}`);
      toast.success("Verification deleted");
      setDeleting(null);
      refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDeleteBusy(false);
    }
  };

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const from = data && data.total > 0 ? (page - 1) * PAGE_SIZE + 1 : 0;
  const to = data ? Math.min(page * PAGE_SIZE, data.total) : 0;
  const hasFilters = query.trim() !== "" || status !== "";

  if (loading && !data) return <HistorySkeleton />;

  if (error && !data) {
    return (
      <EmptyState
        icon={ClipboardList}
        title="Could not load verification history"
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
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-6">
      {/* Toolbar */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <div className="relative flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search product, brand or invoice number…"
            aria-label="Search verification history"
            className="h-9 pl-9"
          />
        </div>
        <div className="flex w-full flex-col gap-1.5 sm:w-44">
          <Label htmlFor="history-status" className="text-xs text-muted-foreground">
            Status
          </Label>
          <Select value={status || "all"} onValueChange={(v) => setStatus(v === "all" ? "" : v)}>
            <SelectTrigger id="history-status" className="h-9 w-full">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {STATUS_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex w-full flex-col gap-1.5 sm:w-52">
          <Label htmlFor="history-sort" className="text-xs text-muted-foreground">
            Sort by
          </Label>
          <Select value={sort} onValueChange={setSort}>
            <SelectTrigger id="history-sort" className="h-9 w-full">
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
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              className="size-10 sm:ms-1 sm:self-end"
              onClick={refresh}
              aria-label="Refresh history"
            >
              <RefreshCw className={loading ? "animate-spin" : undefined} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Refresh</TooltipContent>
        </Tooltip>
      </motion.div>

      {/* Table or empty state */}
      {data && data.total === 0 && !hasFilters ? (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.05 }}
        >
          <EmptyState
            icon={ClipboardList}
            title="No verifications yet"
            description="Upload an invoice and run a verification to see the full report, warranty analysis and OCR results here."
            action={
              <>
                <Button onClick={() => navigateTo("verify")}>New Verification</Button>
                <Button variant="outline" onClick={seedDemo} disabled={seeding}>
                  {seeding ? "Loading…" : "Load Demo Data"}
                </Button>
              </>
            }
          />
        </motion.div>
      ) : data && data.items.length === 0 ? (
        <Card className="rounded-xl">
          <CardContent className="p-6 text-center text-sm text-muted-foreground">
            No verifications match the current filters.
          </CardContent>
        </Card>
      ) : data ? (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.03 }}
        >
          <Card className="rounded-xl">
            <CardContent className="p-0">
              <div className="overflow-x-auto scrollbar-thin">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="text-xs uppercase tracking-wide text-muted-foreground">
                      Report
                    </TableHead>
                    <TableHead className="text-xs uppercase tracking-wide text-muted-foreground">
                      Product
                    </TableHead>
                    <TableHead className="hidden text-xs uppercase tracking-wide text-muted-foreground md:table-cell">
                      Invoice
                    </TableHead>
                    <TableHead className="hidden text-xs uppercase tracking-wide text-muted-foreground lg:table-cell">
                      Verified at
                    </TableHead>
                    <TableHead className="text-xs uppercase tracking-wide text-muted-foreground">
                      Warranty
                    </TableHead>
                    <TableHead className="text-xs uppercase tracking-wide text-muted-foreground">
                      Result
                    </TableHead>
                    <TableHead className="hidden text-xs uppercase tracking-wide text-muted-foreground sm:table-cell">
                      OCR
                    </TableHead>
                    <TableHead className="text-right text-xs uppercase tracking-wide text-muted-foreground">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items.map((row) => (
                    <TableRow
                      key={row.id}
                      className="cursor-pointer hover:bg-accent/50"
                      onClick={() => setSelectedId(row.id)}
                    >
                      <TableCell className="whitespace-nowrap">
                        <span className="font-mono text-xs text-muted-foreground">
                          {row.id.slice(0, 8)}
                        </span>
                      </TableCell>
                      <TableCell className="max-w-[240px]">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-medium">
                            {row.productName || "Unknown product"}
                          </span>
                          {row.isDemo && <DemoBadge className="shrink-0" />}
                        </div>
                        <p className="truncate text-xs text-muted-foreground">
                          {row.brand || "—"}
                        </p>
                        {row.retailer && (
                          <span className="mt-1 inline-flex items-center rounded-md border border-primary/30 bg-primary/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-primary">
                            {RETAILER_LABELS[row.retailer] ?? row.retailer}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="hidden max-w-[160px] md:table-cell">
                        <span className="truncate font-mono text-xs">
                          {row.invoiceNumber || "—"}
                        </span>
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap text-xs text-muted-foreground lg:table-cell">
                        {fmt(row.createdAt, "d MMM yyyy, HH:mm")}
                      </TableCell>
                      <TableCell>
                        <WarrantyBadge status={row.warrantyStatus} />
                      </TableCell>
                      <TableCell>
                        <VerificationBadge status={row.overallStatus} />
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <OcrText conf={row.ocrConfidence} />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-10 text-muted-foreground"
                                aria-label={`View verification report ${row.id.slice(0, 8)}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedId(row.id);
                                }}
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>View report</TooltipContent>
                          </Tooltip>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-10 text-muted-foreground"
                                asChild
                                aria-label={`Download PDF report for ${row.id.slice(0, 8)}`}
                              >
                                <a
                                  href={`/api/reports/${row.id}/pdf`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <FileDown className="h-4 w-4" />
                                </a>
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Download PDF</TooltipContent>
                          </Tooltip>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-10 text-destructive hover:bg-destructive/10"
                                aria-label={`Delete verification ${row.id.slice(0, 8)}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeleting(row);
                                }}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Delete</TooltipContent>
                          </Tooltip>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      ) : null}

      {/* Pagination */}
      {data && data.total > 0 && (
        <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
          <p className="text-xs text-muted-foreground tabular-nums">
            {from}–{to} of {data.total}
          </p>
          <Pagination className="mx-0 w-auto justify-center">
            <PaginationContent>
              <PaginationItem>
                <PaginationPrevious
                  href="#"
                  aria-disabled={page <= 1}
                  className={page <= 1 ? "pointer-events-none opacity-50" : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    setPage((p) => Math.max(1, p - 1));
                  }}
                />
              </PaginationItem>
              {pageTokens(page, totalPages).map((token, i) =>
                token === "ellipsis" ? (
                  <PaginationItem key={`ellipsis-${i}`}>
                    <PaginationEllipsis />
                  </PaginationItem>
                ) : (
                  <PaginationItem key={token}>
                    <PaginationLink
                      href="#"
                      isActive={token === page}
                      aria-label={`Go to page ${token}`}
                      onClick={(e) => {
                        e.preventDefault();
                        setPage(token);
                      }}
                    >
                      {token}
                    </PaginationLink>
                  </PaginationItem>
                )
              )}
              <PaginationItem>
                <PaginationNext
                  href="#"
                  aria-disabled={page >= totalPages}
                  className={page >= totalPages ? "pointer-events-none opacity-50" : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    setPage((p) => Math.min(totalPages, p + 1));
                  }}
                />
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        </div>
      )}

      {/* Detail dialog */}
      <Dialog open={!!selectedId} onOpenChange={(open) => !open && setSelectedId(null)}>
        <DialogContent className="max-h-[88vh] overflow-y-auto scrollbar-thin sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Verification report</DialogTitle>
            <DialogDescription className="font-mono text-xs">
              {selectedId
                ? `Report ${selectedId.slice(0, 8)} · ${fmt(
                    detail.data?.createdAt ?? null,
                    "d MMM yyyy, HH:mm"
                  )}`
                : "Loading report…"}
            </DialogDescription>
          </DialogHeader>
          {detail.loading || !detail.data ? (
            <div className="grid gap-3">
              <div className="flex gap-2">
                <Skeleton className="h-6 w-24" />
                <Skeleton className="h-6 w-24" />
                <Skeleton className="h-6 w-24" />
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-20 w-full" />
              ))}
            </div>
          ) : detail.error ? (
            <div className="grid gap-3">
              <p className="text-sm text-destructive">{detail.error}</p>
              <Button variant="outline" className="w-fit" onClick={detail.refresh}>
                <RefreshCw /> Retry
              </Button>
            </div>
          ) : (
            <ReportBody report={detail.data} />
          )}
          <DialogFooter className="gap-2 sm:justify-between">
            {detail.data && (
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline">
                  <a
                    href={`/api/reports/${detail.data.id}/pdf`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <FileDown /> Download PDF
                  </a>
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    const report = detail.data!;
                    const name = report.invoice?.productName || report.product?.name || "this invoice";
                    setSelectedId(null);
                    window.dispatchEvent(
                      new CustomEvent("claimcheck:ask-ai", {
                        detail: {
                          question: `Explain the verification report for "${name}" (${fmt(report.createdAt, "d MMM yyyy")}) — what do the overall status, the warranty outcome and the most important checks mean?`,
                        },
                      })
                    );
                  }}
                >
                  <Sparkles className="text-ai" /> Ask AI assistant
                </Button>
              </div>
            )}
            <DialogClose asChild>
              <Button variant={detail.data ? "default" : "outline"}>Close</Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this verification?</AlertDialogTitle>
            <AlertDialogDescription>
              The verification record, its checks and the stored report will be
              permanently removed. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/30"
              disabled={deleteBusy}
              onClick={(e) => {
                e.preventDefault();
                confirmDelete();
              }}
            >
              {deleteBusy ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
