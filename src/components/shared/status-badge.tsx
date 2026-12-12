import { cn } from "@/lib/utils";
import {
  BadgeCheck,
  ShieldAlert,
  ShieldQuestion,
  ShieldCheck,
  ShieldOff,
  Shield,
  CircleDashed,
} from "lucide-react";
import type { VerificationStatus, WarrantyStatus, Eligibility } from "@/lib/types";

type Tone = "success" | "warning" | "error" | "info" | "muted";

const toneClasses: Record<Tone, string> = {
  success: "bg-success/12 text-success border-success/30",
  warning: "bg-warning/12 text-warning border-warning/35",
  error: "bg-destructive/12 text-destructive border-destructive/35",
  info: "bg-primary/12 text-primary border-primary/30",
  muted: "bg-muted text-muted-foreground border-border",
};

const dotClasses: Record<Tone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  error: "bg-destructive",
  info: "bg-primary",
  muted: "bg-muted-foreground",
};

function Badge({
  tone,
  icon: Icon,
  children,
  className,
}: {
  tone: Tone;
  icon?: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        toneClasses[tone],
        className
      )}
    >
      {Icon ? <Icon className="h-3.5 w-3.5" /> : <span className={cn("h-1.5 w-1.5 rounded-full", dotClasses[tone])} />}
      {children}
    </span>
  );
}

export function VerificationBadge({
  status,
  className,
}: {
  status: VerificationStatus;
  className?: string;
}) {
  switch (status) {
    case "verified":
      return (
        <Badge tone="success" icon={BadgeCheck} className={className}>
          Verified
        </Badge>
      );
    case "flagged":
      return (
        <Badge tone="warning" icon={ShieldAlert} className={className}>
          Flagged
        </Badge>
      );
    default:
      return (
        <Badge tone="muted" icon={ShieldQuestion} className={className}>
          Manual Review
        </Badge>
      );
  }
}

export function WarrantyBadge({
  status,
  className,
}: {
  status: WarrantyStatus;
  className?: string;
}) {
  switch (status) {
    case "active":
      return (
        <Badge tone="success" icon={ShieldCheck} className={className}>
          Active
        </Badge>
      );
    case "expired":
      return (
        <Badge tone="muted" icon={ShieldOff} className={className}>
          Expired
        </Badge>
      );
    case "not_started":
      return (
        <Badge tone="muted" icon={Shield} className={className}>
          Not Started
        </Badge>
      );
    default:
      return (
        <Badge tone="muted" icon={CircleDashed} className={className}>
          Unknown
        </Badge>
      );
  }
}

export function EligibilityBadge({
  value,
  className,
}: {
  value: Eligibility;
  className?: string;
}) {
  switch (value) {
    case "eligible":
      return (
        <Badge tone="success" className={className}>
          Eligible
        </Badge>
      );
    case "not_eligible":
      return (
        <Badge tone="warning" className={className}>
          Not Eligible
        </Badge>
      );
    default:
      return (
        <Badge tone="muted" className={className}>
          Pending
        </Badge>
      );
  }
}

export function DemoBadge({ className }: { className?: string }) {
  return (
    <Badge tone="info" className={cn("uppercase tracking-wide", className)}>
      Demo
    </Badge>
  );
}

export function ResultPill({
  result,
  className,
}: {
  result: "pass" | "mismatch" | "missing" | "warning";
  className?: string;
}) {
  const map = {
    pass: "success",
    mismatch: "warning",
    missing: "warning",
    warning: "warning",
  } as const;
  const label = { pass: "Match", mismatch: "Mismatch", missing: "Missing", warning: "Review" };
  return (
    <Badge tone={map[result]} className={className}>
      {label[result]}
    </Badge>
  );
}
