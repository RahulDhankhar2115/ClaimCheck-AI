"use client";

// ClaimCheck AI — Settings → Data & Storage + Danger Zone.
//  • Storage stat tiles from GET /api/account/summary (documents, bytes).
//  • Load demo data (seeds ~14 records into THIS user's private workspace).
//  • Export all data (single JSON download of the user's own data).
//  • Clear all my data (typed "ERASE" confirmation; workspace emptied, account kept).
//  • Danger Zone — permanently delete the account (password + typed "DELETE").

import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  Database,
  EyeOff,
  FileDown,
  FileText,
  HardDrive,
  Info,
  Loader2,
  ShieldAlert,
  Sparkles,
  Trash2,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";

import { apiPost } from "@/lib/api-client";
import { useApi } from "@/hooks/use-api";
import type { AccountSummaryDTO } from "@/lib/types";
import { formatBytes } from "@/components/settings/overview-section";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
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
import { cn } from "@/lib/utils";

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : "Request failed";
}

/* ------------------------------------------------------------------ */
/* Storage tiles                                                       */
/* ------------------------------------------------------------------ */

function StorageTile({
  icon: Icon,
  label,
  value,
  hint,
  index,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hint: string;
  index: number;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        reduce
          ? { duration: 0.01 }
          : { type: "spring", stiffness: 320, damping: 26, delay: Math.min(index * 0.05, 0.25) }
      }
      whileHover={reduce ? undefined : { y: -3 }}
      className="rounded-xl border border-border/70 bg-card/85 p-4 shadow-xs backdrop-blur-sm transition-colors hover:border-primary/40"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/12 text-primary">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="font-display text-xl font-semibold tabular-nums leading-none">{value}</span>
      </div>
      <p className="mt-2.5 text-xs font-medium">{label}</p>
      <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{hint}</p>
    </motion.div>
  );
}

function StorageSection({ data }: { data: AccountSummaryDTO | null }) {
  const ws = data?.workspace;

  const tiles = [
    {
      icon: FileText,
      label: "Documents stored",
      value: String(ws?.invoices ?? 0),
      hint: "invoice files uploaded to your workspace",
    },
    {
      icon: HardDrive,
      label: "Storage used",
      value: ws ? formatBytes(ws.documentBytes) : "—",
      hint: "total size of your invoice documents",
    },
    {
      icon: Database,
      label: "Verifications",
      value: String(ws?.verifications ?? 0),
      hint: "claim checks stored with full reports",
    },
    {
      icon: Sparkles,
      label: "Notifications",
      value: ws ? `${ws.notifications} (${ws.unreadNotifications} unread)` : "—",
      hint: "alerts in your in-app notification feed",
    },
  ] as const;

  return (
    <Card className="rounded-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <HardDrive className="h-4.5 w-4.5 text-primary" /> Storage
        </CardTitle>
        <CardDescription>
          Totals for this account&apos;s private workspace. Per-type document breakdowns are not
          recorded — only the totals below.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!ws ? (
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {tiles.map((t) => (
              <div key={t.label} className="rounded-xl border border-border/70 bg-card/60 p-4">
                <div className="flex items-center justify-between">
                  <div className="h-8 w-8 animate-pulse rounded-lg bg-muted" />
                  <div className="h-6 w-12 animate-pulse rounded bg-muted" />
                </div>
                <div className="mt-2.5 h-3 w-24 animate-pulse rounded bg-muted" />
                <div className="mt-1.5 h-2.5 w-32 animate-pulse rounded bg-muted" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {tiles.map((t, i) => (
              <StorageTile
                key={t.label}
                icon={t.icon}
                label={t.label}
                value={t.value}
                hint={t.hint}
                index={i}
              />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Workspace actions (seed / export / clear)                          */
/* ------------------------------------------------------------------ */

function WorkspaceActionsSection({ onWorkspaceChange }: { onWorkspaceChange: () => void }) {
  const [seeding, setSeeding] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearConfirm, setClearConfirm] = useState("");

  const loadDemo = async () => {
    setSeeding(true);
    try {
      await apiPost("/api/demo/seed");
      toast.success("Demo data loaded", {
        description: "Sample products, invoices, verifications and warranties were added to your workspace.",
      });
      onWorkspaceChange();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSeeding(false);
    }
  };

  const exportData = async () => {
    setExporting(true);
    try {
      const res = await fetch("/api/export");
      if (!res.ok) {
        throw new Error(`Export failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `claimcheck-export-${format(new Date(), "yyyyMMdd")}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success("Data exported", {
        description: "A JSON snapshot of your workspace was downloaded.",
      });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  const clearAll = async () => {
    setClearing(true);
    try {
      await apiPost("/api/demo/reset");
      toast.success("Workspace cleared", {
        description: "All your records and files were erased. Your account remains active.",
      });
      onWorkspaceChange();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setClearing(false);
      setClearOpen(false);
      setClearConfirm("");
    }
  };

  const clearArmed = clearConfirm.trim().toUpperCase() === "ERASE";

  return (
    <Card className="rounded-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Database className="h-4.5 w-4.5 text-muted-foreground" /> Workspace data
        </CardTitle>
        <CardDescription>
          Load, export or erase the records stored in your private workspace.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid gap-0.5">
            <p className="text-sm font-medium">Load demo data</p>
            <p className="text-xs text-muted-foreground">
              Populates your own private workspace with a full demo dataset — products, invoices,
              verifications, warranties and notifications, all clearly labelled. Existing demo
              rows are replaced first.
            </p>
          </div>
          <Button variant="outline" onClick={() => void loadDemo()} disabled={seeding} className="h-10 sm:shrink-0">
            {seeding && <Loader2 className="animate-spin" />}
            {seeding ? "Seeding…" : "Load demo data"}
          </Button>
        </div>
        <Separator />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid gap-0.5">
            <p className="text-sm font-medium">Export all data</p>
            <p className="text-xs text-muted-foreground">
              Download a JSON snapshot of every product, invoice, verification, warranty and
              notification in your workspace.
            </p>
          </div>
          <Button variant="outline" onClick={() => void exportData()} disabled={exporting} className="h-10 sm:shrink-0">
            {exporting ? <Loader2 className="animate-spin" /> : <FileDown />}
            {exporting ? "Exporting…" : "Export all data"}
          </Button>
        </div>
        <Separator />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid gap-0.5">
            <p className="text-sm font-medium text-destructive">Clear all my data</p>
            <p className="text-xs text-muted-foreground">
              Empties your workspace — products, invoices, files, verifications, warranties and
              notifications. Your account and settings are kept.
            </p>
          </div>
          <Button
            variant="destructive"
            onClick={() => setClearOpen(true)}
            disabled={clearing}
            className="h-10 sm:shrink-0"
          >
            <Trash2 />
            Clear all my data
          </Button>
        </div>
      </CardContent>

      {/* Typed-confirmation dialog */}
      <AlertDialog open={clearOpen} onOpenChange={(open) => {
        setClearOpen(open);
        if (!open) setClearConfirm("");
      }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <TriangleAlert className="h-4.5 w-4.5 text-destructive" aria-hidden="true" />
              Clear everything in your workspace?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Every product, invoice, verification, warranty, notification and stored file in your
              private workspace will be permanently erased. Your account, settings and password
              remain untouched. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="clear-confirm" className="text-xs">
              Type <span className="font-mono font-bold text-destructive">ERASE</span> to confirm
            </Label>
            <Input
              id="clear-confirm"
              value={clearConfirm}
              onChange={(e) => setClearConfirm(e.target.value)}
              placeholder="ERASE"
              autoComplete="off"
              className="h-10 font-mono uppercase"
              aria-invalid={!clearArmed && clearConfirm.length > 0}
              disabled={clearing}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={clearing}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={cn(
                "bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/30",
                !clearArmed && "pointer-events-none opacity-50"
              )}
              disabled={!clearArmed || clearing}
              onClick={(e) => {
                e.preventDefault();
                void clearAll();
              }}
            >
              {clearing ? "Clearing…" : "Erase my workspace"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Danger zone — permanent account deletion                             */
/* ------------------------------------------------------------------ */

function DangerZone() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);

  const confirmArmed = confirmText.trim().toUpperCase() === "DELETE" && password.length > 0;

  const deleteAccount = async () => {
    setDeleting(true);
    try {
      await apiPost("/api/account/delete", { password });
      toast.success("Account deleted", {
        description: "Your account and every stored record were permanently removed.",
      });
      setOpen(false);
      window.setTimeout(() => window.location.reload(), 1000);
    } catch (e) {
      toast.error(errorMessage(e), {
        description: "Account deletion cancelled — nothing was removed.",
      });
      setDeleting(false);
    }
  };

  return (
    <Card className="rounded-xl border-destructive/40 bg-destructive/5">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base text-destructive">
          <ShieldAlert className="h-4.5 w-4.5" aria-hidden="true" /> Danger zone
        </CardTitle>
        <CardDescription>
          Irreversible actions. Only proceed if you are certain.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid gap-0.5">
            <p className="text-sm font-medium text-destructive">Delete account permanently</p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Deletes this account and all of its data: every invoice, uploaded file, verification
              report, product, warranty and notification is erased forever. This cannot be undone.
            </p>
          </div>
          <Button variant="destructive" className="h-10 sm:shrink-0" onClick={() => setOpen(true)}>
            <Trash2 />
            Delete account
          </Button>
        </div>
      </CardContent>

      <AlertDialog open={open} onOpenChange={(openState) => {
        if (deleting) return;
        setOpen(openState);
        if (!openState) {
          setPassword("");
          setConfirmText("");
        }
      }}>
        <AlertDialogContent className="border-destructive/40">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <TriangleAlert className="h-4.5 w-4.5" aria-hidden="true" />
              Delete your account permanently?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This removes your account together with all invoices, uploaded files, verification
              reports, products, warranties and notifications, and signs out every device. The
              deletion is permanent and cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-2">
              <Label htmlFor="delete-password" className="text-xs">Your password</Label>
              <Input
                id="delete-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={deleting}
                className="h-10"
                maxLength={128}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="delete-confirm" className="text-xs">
                Type <span className="font-mono font-bold text-destructive">DELETE</span> to confirm
              </Label>
              <Input
                id="delete-confirm"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="DELETE"
                autoComplete="off"
                className="h-10 font-mono uppercase"
                aria-invalid={confirmText.length > 0 && confirmText.trim().toUpperCase() !== "DELETE"}
                disabled={deleting}
              />
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/30"
              disabled={!confirmArmed || deleting}
              onClick={(e) => {
                e.preventDefault();
                void deleteAccount();
              }}
            >
              {deleting ? "Deleting account…" : "Delete everything forever"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Privacy & data handling notice                                      */
/* ------------------------------------------------------------------ */

const PRIVACY_ITEMS: { icon: LucideIcon; text: string }[] = [
  {
    icon: HardDrive,
    text: "Documents and invoices are stored locally in the uploads/ directory and can be deleted individually at any time.",
  },
  {
    icon: EyeOff,
    text: "Nothing is sent to any external service unless you explicitly enable AI-assisted extraction and give consent.",
  },
  {
    icon: FileText,
    text: "Verification reports are informational summaries and do not constitute legal or financial advice.",
  },
];

function PrivacySection() {
  return (
    <Card className="rounded-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-display text-base">
          <Info className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          Privacy &amp; security
        </CardTitle>
        <CardDescription>How your data is handled.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {PRIVACY_ITEMS.map((item) => (
          <p key={item.text} className="flex items-start gap-2.5 text-sm text-muted-foreground">
            <item.icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="leading-relaxed">{item.text}</span>
          </p>
        ))}
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Section                                                             */
/* ------------------------------------------------------------------ */

export function DataSection() {
  const { data, refresh } = useApi<AccountSummaryDTO>("/api/account/summary");
  return (
    <div className="grid gap-4 sm:gap-6">
      <StorageSection data={data} />
      <WorkspaceActionsSection onWorkspaceChange={refresh} />
      <PrivacySection />
    </div>
  );
}

export { DangerZone };
