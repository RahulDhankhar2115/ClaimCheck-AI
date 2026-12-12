"use client";

// Global command palette (Ctrl/Cmd+K), keyboard shortcuts help dialog ("?") and a
// self-contained layer that mounts both. Render <GlobalCommandLayer /> once anywhere
// (currently in the app Topbar) to get palette + shortcuts everywhere in the app.

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  Database,
  Download,
  Home,
  Loader2,
  Moon,
  Package,
  Search,
  Settings as SettingsIcon,
  ShieldCheck,
  Sun,
} from "lucide-react";

import { apiPost } from "@/lib/api-client";
import { navigateTo } from "@/lib/hash-router";
import type { DemoSeedResult, HistoryRow, ProductDTO } from "@/lib/types";
import { VerificationBadge } from "@/components/shared/status-badge";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { NAV_ITEMS } from "./nav-items";

/** Custom event other components dispatch to open the palette without prop drilling. */
export const OPEN_PALETTE_EVENT = "claimcheck:open-palette";

/** Dispatch the palette-open event from any component (topbar trigger, settings, landing). */
export function openCommandPalette(): void {
  document.dispatchEvent(new CustomEvent(OPEN_PALETTE_EVENT));
}

interface SearchResults {
  products: ProductDTO[];
  verifications: HistoryRow[];
}

/** GET /api/export response shape (see src/app/api/export/route.ts). */
interface ExportPayload {
  products: ProductDTO[];
  invoices: unknown[];
  warranties: unknown[];
  verifications: unknown[];
  notifications: unknown[];
  exportedAt: string;
}

/** Hydration-safe no-op subscription (mirrors the useMounted helper pattern). */
const emptySubscribe = () => () => {};

/** Platform detection via an external store snapshot — client truth, SSR fallback. */
export function useIsMac(): boolean {
  const userAgent = useSyncExternalStore(
    emptySubscribe,
    () => navigator.userAgent,
    () => ""
  );
  return /mac|iphone|ipad|ipod/i.test(userAgent);
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [seedConfirm, setSeedConfirm] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [exporting, setExporting] = useState(false);
  const { resolvedTheme, setTheme } = useTheme();

  // Live-search mode: once two+ characters are typed, the "Search" group queries
  // /api/search and renders server-filtered results. cmdk's local filtering stays
  // enabled for the static groups; the dynamic items embed the current query in
  // their `value` so they always survive that filter.
  const searchActive = query.trim().length >= 2;
  const queryKey = query.trim();

  /** Close the palette and clear the query — every close path must use this. */
  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
  }, []);

  const handleOpenChange = useCallback((next: boolean) => {
    setOpen(next);
    if (!next) setQuery("");
  }, []);

  /** Close the palette, then perform the navigation / action. */
  const run = useCallback((action: () => void) => {
    close();
    action();
  }, [close]);

  // Ctrl/Cmd+K toggles the palette from anywhere; the custom event lets other
  // components (topbar trigger, settings, landing) open it without prop drilling.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpenEvent = () => setOpen(true);
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener(OPEN_PALETTE_EVENT, onOpenEvent);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener(OPEN_PALETTE_EVENT, onOpenEvent);
    };
  }, []);

  // Debounced live search (250ms) against /api/search with request cancellation.
  // All state transitions happen inside the async timer callback, never in the effect body.
  useEffect(() => {
    const q = query.trim();
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      if (!open || q.length < 2) {
        setResults(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`Search failed (${res.status})`);
        setResults((await res.json()) as SearchResults);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setResults(null);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, open]);

  const toggleTheme = useCallback(() => {
    close();
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  }, [close, resolvedTheme, setTheme]);

  const seedDemo = async () => {
    setSeeding(true);
    try {
      const result = await apiPost<DemoSeedResult>("/api/demo/seed");
      const { created } = result;
      toast.success(
        `Demo data loaded — ${created.products} products, ${created.verifications} verifications, ${created.warranties} warranties, ${created.notifications} notifications`
      );
      setSeedConfirm(false);
      // Reload so every view reflects the freshly seeded data; the short delay
      // lets the toast become visible before the page unloads.
      window.setTimeout(() => window.location.reload(), 900);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not seed demo data");
      setSeeding(false);
    }
  };

  const exportData = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const res = await fetch("/api/export");
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const data = (await res.json()) as ExportPayload;
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `claimcheck-export-${format(new Date(), "yyyy-MM-dd")}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success(
        `Exported ${data.products.length} products, ${data.verifications.length} verifications and ${data.warranties.length} warranties`
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="overflow-hidden p-0">
          <DialogHeader className="sr-only">
            <DialogTitle>Command palette</DialogTitle>
            <DialogDescription>
              Jump to a view, run an action or search your products and verifications.
            </DialogDescription>
          </DialogHeader>
          <Command
            className="[&_[cmdk-group-heading]]:text-muted-foreground **:data-[slot=command-input-wrapper]:h-12 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group]]:px-2 [&_[cmdk-group]:not([hidden])_~[cmdk-group]]:pt-0 [&_[cmdk-input-wrapper]_svg]:h-5 [&_[cmdk-input-wrapper]_svg]:w-5 [&_[cmdk-input]]:h-12 [&_[cmdk-item]]:px-2 [&_[cmdk-item]]:py-3 [&_[cmdk-item]_svg]:h-5 [&_[cmdk-item]_svg]:w-5"
          >
            {/* cmdk v1: the search text is controlled on the Input, never on the
                Command root (root value/onValueChange control the selected item). */}
            <CommandInput
              placeholder="Search or jump to…"
              value={query}
              onValueChange={setQuery}
            />
            <CommandList className="max-h-[min(70vh,26rem)]">
              <CommandEmpty>No matching commands.</CommandEmpty>
              {searchActive && (
                <CommandGroup heading="Search">
                  {loading && (
                    <CommandItem disabled className="text-sm" value={`searching-${queryKey}`}>
                      <Loader2 className="animate-spin" />
                      <span className="text-muted-foreground">Searching…</span>
                    </CommandItem>
                  )}
                  {!loading &&
                    results !== null &&
                    results.products.length === 0 &&
                    results.verifications.length === 0 && (
                      <CommandItem disabled className="text-sm text-muted-foreground" value={`no-results-${queryKey}`}>
                        <Search />
                        <span>No results found</span>
                      </CommandItem>
                    )}
                  {!loading &&
                    results?.products.map((p) => (
                      <CommandItem
                        key={p.id}
                        value={`product-${p.id}-${p.name}-${p.brand}-${queryKey}`}
                        onSelect={() => run(() => navigateTo("registry"))}
                      >
                        <Package />
                        <span className="truncate font-medium">{p.name}</span>
                        <span className="truncate text-xs text-muted-foreground">{p.brand}</span>
                        <CommandShortcut>Registry</CommandShortcut>
                      </CommandItem>
                    ))}
                  {!loading &&
                    results?.verifications.map((v) => (
                      <CommandItem
                        key={v.id}
                        value={`verification-${v.id}-${v.productName ?? ""}-${queryKey}`}
                        onSelect={() => run(() => navigateTo("history"))}
                      >
                        <ShieldCheck />
                        <span className="truncate font-medium">{v.productName || "Verification"}</span>
                        <VerificationBadge status={v.overallStatus} />
                        <CommandShortcut>History</CommandShortcut>
                      </CommandItem>
                    ))}
                </CommandGroup>
              )}
              <CommandGroup heading="Navigation">
                {NAV_ITEMS.map((item) => (
                  <CommandItem
                    key={item.view}
                    value={`navigation-${item.label}`}
                    onSelect={() => run(() => navigateTo(item.view))}
                  >
                    <item.icon />
                    <span>{item.label}</span>
                  </CommandItem>
                ))}
                <CommandItem
                  value="navigation-back-to-landing"
                  onSelect={() => run(() => navigateTo("landing"))}
                >
                  <Home />
                  <span>Back to landing</span>
                </CommandItem>
              </CommandGroup>
              <CommandGroup heading="Actions">
                <CommandItem value="action-toggle-theme" onSelect={toggleTheme}>
                  {resolvedTheme === "dark" ? <Sun /> : <Moon />}
                  <span>Toggle theme</span>
                  <CommandShortcut>{resolvedTheme === "dark" ? "Light" : "Dark"}</CommandShortcut>
                </CommandItem>
                <CommandItem
                  value="action-seed-demo-data"
                  onSelect={() => {
                    close();
                    setSeedConfirm(true);
                  }}
                >
                  <Database />
                  <span>Seed demo data…</span>
                </CommandItem>
                <CommandItem
                  value="action-export-all-data"
                  onSelect={() => {
                    close();
                    void exportData();
                  }}
                >
                  <Download />
                  <span>Export all data</span>
                </CommandItem>
                <CommandItem
                  value="action-open-settings"
                  onSelect={() => run(() => navigateTo("settings"))}
                >
                  <SettingsIcon />
                  <span>Open settings</span>
                </CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>

      {/* Confirmation for the "Seed demo data…" palette action. */}
      <AlertDialog open={seedConfirm} onOpenChange={setSeedConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Seed demo data?</AlertDialogTitle>
            <AlertDialogDescription>
              This populates your workspace with sample products, invoices, verifications and
              warranties through the real processing pipeline. The page reloads afterwards so
              every view reflects the new records.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={seeding}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={seeding}
              onClick={(e) => {
                e.preventDefault();
                void seedDemo();
              }}
            >
              {seeding ? "Seeding…" : "Seed demo data"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function ShortcutsDialog() {
  const [open, setOpen] = useState(false);
  const isMac = useIsMac();

  // "?" opens this help dialog — unless the keystroke lands inside a text field.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "?") return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        target.matches('input, textarea, [contenteditable="true"]')
      ) {
        return;
      }
      setOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const shortcuts: { keys: string; label: string }[] = [
    { keys: isMac ? "⌘ K" : "Ctrl K", label: "Open the command palette" },
    { keys: "?", label: "Show this shortcuts help" },
    { keys: "Esc", label: "Close dialogs and menus" },
    { keys: "↑ ↓", label: "Move through palette results" },
    { keys: "Enter", label: "Run the selected command" },
  ];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">Keyboard shortcuts</DialogTitle>
          <DialogDescription>Power through ClaimCheck AI without touching the mouse.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1">
          {shortcuts.map((shortcut) => (
            <div
              key={shortcut.label}
              className="flex items-center justify-between gap-4 rounded-lg px-3 py-2 transition-colors hover:bg-accent/50"
            >
              <span className="text-sm text-muted-foreground">{shortcut.label}</span>
              <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                {shortcut.keys}
              </kbd>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Self-contained global layer: command palette + shortcuts help. Mount anywhere, once. */
export function GlobalCommandLayer() {
  return (
    <>
      <CommandPalette />
      <ShortcutsDialog />
    </>
  );
}
