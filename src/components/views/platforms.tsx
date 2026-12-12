"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Store,
  Zap,
  Cpu,
  Sparkles,
  BadgeCheck,
  ScanSearch,
  ShieldCheck,
  Hash,
  FileText,
  ArrowRight,
  Info,
  Loader2,
  Package,
  UtensilsCrossed,
  Pill,
  Shirt,
  ShoppingBasket,
  Sofa,
  Baby,
  Dumbbell,
  Glasses,
  Plane,
  Wrench,
  Car,
  Gem,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { navigateTo } from "@/lib/hash-router";
import { apiGet } from "@/lib/api-client";
import type { RetailerDTO } from "@/lib/types";
import { cn } from "@/lib/utils";

const KIND_META: Record<string, { label: string; icon: typeof Store }> = {
  marketplace: { label: "Marketplaces", icon: Store },
  "quick-commerce": { label: "Quick Commerce", icon: Zap },
  electronics: { label: "Electronics Stores", icon: Cpu },
  fashion: { label: "Fashion", icon: Shirt },
  grocery: { label: "Grocery & Supermarkets", icon: ShoppingBasket },
  "food-delivery": { label: "Food Delivery", icon: UtensilsCrossed },
  pharmacy: { label: "Pharmacy & Health", icon: Pill },
  beauty: { label: "Beauty & Wellness", icon: Sparkles },
  furniture: { label: "Furniture & Home", icon: Sofa },
  kids: { label: "Kids", icon: Baby },
  sports: { label: "Sports", icon: Dumbbell },
  eyewear: { label: "Eyewear", icon: Glasses },
  travel: { label: "Travel & Rides", icon: Plane },
  services: { label: "Home Services", icon: Wrench },
  automotive: { label: "Vehicle Dealers", icon: Car },
  jewellery: { label: "Jewellery", icon: Gem },
};

function initialsOf(name: string): string {
  const letters = name.match(/\b[A-Za-z]/g) ?? ["?"];
  return letters.slice(0, 2).join("").toUpperCase();
}

export function PlatformsView() {
  const [retailers, setRetailers] = useState<RetailerDTO[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    apiGet<{ total: number; retailers: RetailerDTO[] }>("/api/retailers")
      .then((res) => {
        if (alive) setRetailers(res.retailers);
      })
      .catch((e) => {
        if (alive) setError((e as Error).message || "Could not load the platform registry.");
      });
    return () => {
      alive = false;
    };
  }, []);

  const grouped = useMemo(() => {
    if (!retailers) return null;
    const groups = new Map<string, RetailerDTO[]>();
    for (const r of retailers) {
      const list = groups.get(r.kind) ?? [];
      list.push(r);
      groups.set(r.kind, list);
    }
    return [...groups.entries()];
  }, [retailers]);

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      {/* Hero */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="border-primary/40 text-primary">
            <ScanSearch className="mr-1 h-3 w-3" />
            Invoice Intelligence
          </Badge>
        </div>
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">
            Supported Platforms
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            ClaimCheck AI understands the real invoice layouts of 50+ Indian platforms — shopping,
            quick-commerce, food delivery, pharmacy, furniture, travel, vehicle dealers and
            jewellery. Upload a bill from any of them and the engine detects the platform,
            validates order-id formats, GSTIN structure and checksum, and applies the right
            extraction rules automatically.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { icon: Store, label: "Platforms understood", value: retailers?.length ?? "—" },
            { icon: BadgeCheck, label: "GSTIN checksum", value: "Real algorithm" },
            { icon: Hash, label: "Order-id formats", value: "Validated" },
            { icon: ShieldCheck, label: "Unknown invoices", value: "Generic mode" },
          ].map((stat) => (
            <Card key={stat.label} className="rounded-xl">
              <CardContent className="p-4">
                <stat.icon className="h-4 w-4 text-primary" />
                <div className="mt-2 text-lg font-semibold leading-tight">{stat.value}</div>
                <div className="text-xs text-muted-foreground">{stat.label}</div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>

      {/* List */}
      {error && (
        <Card className="rounded-xl border-destructive/30">
          <CardContent className="flex items-center gap-2 p-4 text-sm text-destructive">
            <Info className="h-4 w-4" /> {error}
          </CardContent>
        </Card>
      )}

      {!retailers && !error && (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading platform registry…
        </div>
      )}

      {grouped?.map(([kind, list], gi) => {
        const meta = KIND_META[kind] ?? { label: kind, icon: Package };
        return (
          <section key={kind} className="space-y-3">
            <div className="flex items-center gap-2">
              <meta.icon className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                {meta.label}
              </h2>
              <span className="text-xs text-muted-foreground">
                {list.length} platform{list.length === 1 ? "" : "s"}
              </span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((r, i) => (
                <motion.div
                  key={r.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(gi * 0.05 + i * 0.04, 0.4), duration: 0.3 }}
                >
                  <Card className="h-full rounded-xl transition-colors hover:border-primary/40">
                    <CardContent className="flex h-full flex-col p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-sm font-bold text-primary">
                            {initialsOf(r.name)}
                          </span>
                          <div>
                            <div className="text-sm font-semibold leading-tight">{r.name}</div>
                            <div className={cn("text-[11px] uppercase tracking-wide text-muted-foreground")}>
                              {meta.label}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 space-y-2.5 text-xs">
                        {r.orderIdFormat && (
                          <div className="flex items-start gap-2">
                            <Hash className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary/80" />
                            <div className="min-w-0">
                              <span className="font-medium">Order ID:</span>{" "}
                              <span className="text-muted-foreground">{r.orderIdFormat}</span>
                              {r.orderIdExample && (
                                <div className="mt-0.5 break-all font-mono text-[10px] text-muted-foreground/80">
                                  e.g. {r.orderIdExample}
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                        {r.invoiceNumberFormat && (
                          <div className="flex items-start gap-2">
                            <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary/80" />
                            <div className="min-w-0">
                              <span className="font-medium">Invoice number:</span>{" "}
                              <span className="text-muted-foreground">{r.invoiceNumberFormat}</span>
                            </div>
                          </div>
                        )}
                        <div className="flex items-start gap-2">
                          <BadgeCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary/80" />
                          <div className="min-w-0">
                              <span className="font-medium">GSTIN validation:</span>{" "}
                              <span className="text-muted-foreground">15-char structure + checksum</span>
                          </div>
                        </div>
                      </div>

                      <p className="mt-3 flex-1 text-xs leading-relaxed text-muted-foreground">
                        {r.notes}
                      </p>
                    </CardContent>
                  </Card>
                </motion.div>
              ))}
            </div>
          </section>
        );
      })}

      {/* Footer CTA */}
      {retailers && (
        <Card className="rounded-xl border-primary/30 bg-primary/[0.04]">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div>
              <div className="text-sm font-semibold">Upload a bill from any platform</div>
              <p className="mt-1 text-xs text-muted-foreground">
                Invoices from unlisted shops still work — the engine falls back to generic
                tax-invoice validation with the same GSTIN and amount checks.
              </p>
            </div>
            <Button className="rounded-lg" onClick={() => navigateTo("verify")}>
              Start a verification <ArrowRight className="ml-1.5 h-4 w-4" />
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
