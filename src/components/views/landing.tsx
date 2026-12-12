"use client";

// ClaimCheck AI — marketing landing page (pre-auth home screen).
// Guests land here first; every CTA funnels into the sign-in view (guests on
// any app hash see LoginView), so "Start Verification" becomes
// Landing → Sign in → app. Authenticated visitors get live stats.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  animate,
  motion,
  useAnimationFrame,
  useInView,
  useReducedMotion,
  useMotionValue,
  useSpring,
  useTransform,
} from "framer-motion";
import {
  ArrowRight,
  ShieldCheck,
  FileSearch,
  ScanText,
  ListChecks,
  ShieldAlert,
  ClipboardCheck,
  Database,
  Lock,
  Trash2,
  Sparkles,
  Eye,
  LineChart,
  Package,
  FlaskConical,
  Server,
  Cpu,
  FileCheck2,
  ChevronRight,
  BadgeCheck,
  AlertTriangle,
  CircleHelp,
  Store,
  ShoppingBag,
  Zap,
  ShoppingCart,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LogoMark, LogoFull } from "@/components/brand/logo";
import { useApi } from "@/hooks/use-api";
import { navigateTo } from "@/lib/hash-router";
import { useAuth } from "@/hooks/use-auth";
import type { DashboardSummary } from "@/lib/types";
import { ThemeToggle } from "@/components/app-shell/theme-toggle";

const fadeUp = {
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-60px" },
  transition: { duration: 0.55, ease: [0.21, 0.47, 0.32, 0.98] as const },
};

const stagger = (i: number) => ({ ...fadeUp, transition: { ...fadeUp.transition, delay: i * 0.07 } });

const inrFormatter = new Intl.NumberFormat("en-IN");

/** Counts from 0 up to `value` when scrolled into view; jumps straight to the value when reduced motion is preferred. */
function AnimatedNumber({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const reduceMotion = useReducedMotion();
  const current = useMotionValue(0);
  const formatted = useTransform(current, (v) => inrFormatter.format(Math.round(v)));

  useEffect(() => {
    if (!inView) return;
    if (reduceMotion || value <= 0) {
      current.set(value);
      return;
    }
    const controls = animate(current, value, {
      duration: 1.4,
      ease: [0.16, 1, 0.3, 1],
    });
    return () => controls.stop();
  }, [inView, value, reduceMotion, current]);

  return (
    <motion.span ref={ref} className="tabular-nums">
      {formatted}
    </motion.span>
  );
}

const MARQUEE_SPEED_PX_PER_S = 40;

const RETAILERS: { name: string; icon: LucideIcon }[] = [
  { name: "Amazon", icon: Store },
  { name: "Flipkart", icon: ShoppingBag },
  { name: "Zepto", icon: Zap },
  { name: "Blinkit", icon: ShoppingCart },
  { name: "Croma", icon: Store },
  { name: "Myntra", icon: ShoppingBag },
  { name: "Meesho", icon: ShoppingBag },
  { name: "Zomato", icon: Truck },
  { name: "Reliance Digital", icon: Truck },
  { name: "Vijay Sales", icon: ShoppingCart },
  { name: "Tata Neu", icon: Store },
  { name: "Apple Store", icon: ShoppingBag },
];

/** Seamless infinite marquee of retailer pills — driven by useAnimationFrame so it pauses on hover and never runs under reduced motion. */
function RetailerMarquee() {
  const reduceMotion = useReducedMotion();
  const x = useMotionValue(0);
  const [paused, setPaused] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);

  useAnimationFrame((_, delta) => {
    if (paused || reduceMotion) return;
    const half = listRef.current?.offsetWidth ?? 0;
    if (half < 2) return;
    let next = x.get() - (delta / 1000) * MARQUEE_SPEED_PX_PER_S;
    if (next <= -half) next %= half;
    x.set(next);
  });

  const renderList = (hidden: boolean) => (
    <ul aria-hidden={hidden ? true : undefined} className="flex items-center gap-3 pr-3">
      {RETAILERS.map(({ name, icon: Icon }) => (
        <li
          key={name}
          className="flex shrink-0 items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium"
        >
          <Icon className="h-4 w-4 text-primary" />
          {name}
        </li>
      ))}
    </ul>
  );

  return (
    <div
      className="relative mt-6 overflow-hidden"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 z-10 w-20 bg-gradient-to-r from-background to-transparent" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 z-10 w-20 bg-gradient-to-l from-background to-transparent" />
      <motion.div style={{ x }} className="flex w-max items-center">
        {renderList(false)}
        {renderList(true)}
      </motion.div>
    </div>
  );
}

export function LandingView() {
  const { status } = useAuth();
  // Only the signed-in owner gets live stats; guests never hit the auth-gated API.
  const { data: summary } = useApi<DashboardSummary>(
    status === "authenticated" ? "/api/dashboard/summary" : null
  );
  const reduceMotion = useReducedMotion();

  // Pointer-tracked 3D tilt for the hero mockup (fine pointers only, spring-smoothed).
  const tiltRx = useMotionValue(0);
  const tiltRy = useMotionValue(0);
  const smoothTiltRx = useSpring(tiltRx, { stiffness: 160, damping: 18 });
  const smoothTiltRy = useSpring(tiltRy, { stiffness: 160, damping: 18 });
  const finePointer = useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia("(pointer: fine)");
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia("(pointer: fine)").matches,
    () => false,
  );

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Nav */}
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <button onClick={() => navigateTo("landing")} aria-label="ClaimCheck AI home" className="rounded-lg">
            <LogoFull size={34} />
          </button>
          <nav className="hidden items-center gap-1 md:flex" aria-label="Landing sections">
            {[
              ["How it works", "#how-it-works"],
              ["Capabilities", "#capabilities"],
              ["Technology", "#technology"],
              ["Security", "#security"],
            ].map(([label, href]) => (
              <a
                key={href}
                href={href}
                className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                {label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button onClick={() => navigateTo("overview")} variant="outline" className="hidden h-10 rounded-lg sm:inline-flex">
              Sign In
            </Button>
            <Button onClick={() => navigateTo("verify")} className="h-10 rounded-lg font-semibold">
              Start Verification
            </Button>
          </div>
        </div>
      </header>

      <div className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="absolute inset-0 bg-grid bg-grid-fade [background-position:center]" aria-hidden="true" />
          <div className="absolute -top-32 left-1/2 h-96 w-[46rem] -translate-x-1/2 rounded-full bg-primary/14 blur-3xl" aria-hidden="true" />
          <div className="absolute -right-24 top-40 h-64 w-64 rounded-full bg-ai/10 blur-3xl" aria-hidden="true" />
          {!reduceMotion && (
            <motion.div
              aria-hidden="true"
              className="absolute -left-28 bottom-16 h-72 w-72 rounded-full bg-primary/12 blur-3xl will-change-transform"
              animate={{ x: [0, 30, -20, 0], y: [0, -25, 15, 0] }}
              transition={{ duration: 14, repeat: Infinity, ease: "easeInOut" }}
            />
          )}
          {!reduceMotion && (
            <motion.div
              aria-hidden="true"
              className="absolute -right-20 top-64 h-56 w-56 rounded-full bg-ai/8 blur-3xl will-change-transform"
              animate={{ x: [0, -25, 20, 0], y: [0, 20, -15, 0] }}
              transition={{ duration: 16, repeat: Infinity, ease: "easeInOut" }}
            />
          )}
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-[1.05fr_0.95fr]">
            <motion.div initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.65, ease: [0.21, 0.47, 0.32, 0.98] }}>
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary">
                <Sparkles className="h-3.5 w-3.5" />
                AI-powered warranty & claim verification
              </div>
              <h1 className="font-display text-4xl font-extrabold leading-[1.08] tracking-tight text-balance sm:text-5xl lg:text-[3.4rem]">
                Verify Smarter.
                <br />
                <span className="bg-gradient-to-r from-[#FF7849] via-[#FFA365] to-[#A3E635] bg-clip-text text-transparent">Protect Every Purchase.</span>
              </h1>
              <p className="mt-5 max-w-lg text-base leading-relaxed text-muted-foreground text-pretty sm:text-lg">
                An intelligent platform that analyzes product invoices, validates warranty information and
                simplifies claim verification — with explainable results, never guesswork.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <motion.div whileTap={{ scale: 0.98 }} className="relative overflow-hidden rounded-xl glow-primary">
                  <Button size="lg" onClick={() => navigateTo("verify")} className="h-12 rounded-xl px-6 text-base font-semibold">
                    Start Verification <ArrowRight className="ml-1 h-4.5 w-4.5" />
                  </Button>
                  {!reduceMotion && (
                    <motion.span
                      aria-hidden="true"
                      className="absolute inset-y-0 -left-1/2 w-1/3 rotate-12 bg-gradient-to-r from-transparent via-white/25 to-transparent"
                      animate={{ x: ["-150%", "350%"] }}
                      transition={{ duration: 2.6, repeat: Infinity, repeatDelay: 2.2, ease: "easeInOut" }}
                    />
                  )}
                </motion.div>
                <motion.div whileTap={{ scale: 0.98 }}>
                  <Button size="lg" variant="outline" onClick={() => navigateTo("overview")} className="h-12 rounded-xl px-6 text-base">
                    Sign In to Platform
                  </Button>
                </motion.div>
              </div>
              <p className="mt-6 text-xs text-muted-foreground">
                Private sign-in protected vault — your documents stay on your deployment.
              </p>
            </motion.div>

            {/* Hero product mockup */}
            <motion.div
              initial={{ opacity: 0, y: 32, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.7, delay: 0.15, ease: [0.21, 0.47, 0.32, 0.98] }}
              className="relative mx-auto w-full max-w-md"
              style={{ rotateX: smoothTiltRx, rotateY: smoothTiltRy, transformPerspective: 900 }}
              onPointerMove={(e) => {
                if (!finePointer || reduceMotion) return;
                const rect = e.currentTarget.getBoundingClientRect();
                tiltRy.set(((e.clientX - rect.left) / rect.width - 0.5) * 10);
                tiltRx.set(-((e.clientY - rect.top) / rect.height - 0.5) * 10);
              }}
              onPointerLeave={() => {
                tiltRx.set(0);
                tiltRy.set(0);
              }}
            >
              <div className="rounded-2xl border border-border bg-card p-5 shadow-2xl shadow-primary/10">
                <div className="flex items-center justify-between border-b border-border pb-4">
                  <div className="flex items-center gap-2.5">
                    <LogoMark size={30} />
                    <div>
                      <div className="font-display text-sm font-bold">Verification Report</div>
                      <div className="text-[10px] text-muted-foreground">INV-2024-0091 · TechMart Electronics</div>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-2.5 py-1 text-[11px] font-semibold text-success">
                    <BadgeCheck className="h-3.5 w-3.5" /> Verified
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 py-4">
                  {[
                    ["OCR confidence", "94%"],
                    ["Warranty", "Active · 24 mo"],
                    ["Checks passed", "10 / 11"],
                    ["Expiry", "in 642 days"],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-lg bg-muted/50 px-3 py-2.5">
                      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{k}</div>
                      <div className="mt-0.5 font-display text-sm font-semibold">{v}</div>
                    </div>
                  ))}
                </div>
                <div className="space-y-2">
                  {[
                    ["Product name consistency", "pass"],
                    ["Model number match", "pass"],
                    ["Serial number match", "pass"],
                    ["Invoice arithmetic", "pass"],
                    ["Warranty period", "pass"],
                  ].map(([label] ) => (
                    <div key={label} className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">{label}</span>
                      <span className="inline-flex items-center gap-1 font-medium text-success">
                        <ShieldCheck className="h-3.5 w-3.5" /> Match
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <motion.div
                animate={reduceMotion ? { y: 0 } : { y: [0, -8, 0] }}
                transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
                className="absolute -left-6 -top-5 hidden rounded-xl border border-border bg-popover px-3 py-2 shadow-lg sm:block"
              >
                <div className="flex items-center gap-2 text-xs font-medium">
                  <ScanText className="h-4 w-4 text-primary" /> OCR extraction complete
                </div>
              </motion.div>
              <motion.div
                animate={reduceMotion ? { y: 0 } : { y: [0, 8, 0] }}
                transition={{ duration: 5, repeat: Infinity, ease: "easeInOut", delay: 0.8 }}
                className="absolute -bottom-5 -right-4 hidden rounded-xl border border-border bg-popover px-3 py-2 shadow-lg sm:block"
              >
                <div className="flex items-center gap-2 text-xs font-medium">
                  <Eye className="h-4 w-4 text-ai" /> Explainable checks
                </div>
              </motion.div>
            </motion.div>
          </div>
        </section>

        {/* Supported retailers marquee */}
        <section aria-label="Supported retailers" className="pb-10 pt-4 sm:pt-6">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-center text-sm font-medium text-muted-foreground">
              Works with invoices from every major platform
            </h2>
            <RetailerMarquee />
          </div>
        </section>

        {/* Live stats strip — signed-in visitors only (guests skip the auth-gated API). */}
        {summary && (
          <section className="border-y border-border/60 bg-card/30">
            <div className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-4 py-8 sm:px-6 md:grid-cols-4">
              {[
                { value: summary.totalVerifications, label: "Verifications run" },
                { value: summary.totalProducts, label: "Products protected" },
                { value: summary.activeWarranties, label: "Warranties tracked" },
                {
                  value: summary.totalVerifications > 0 ? Math.round(summary.successRate * 100) : 0,
                  label: "% verified on first pass",
                },
              ].map((s, i) => (
                <motion.div key={s.label} {...stagger(i)} className="text-center md:text-left">
                  <div className="font-display text-3xl font-extrabold tracking-tight">
                    <AnimatedNumber value={s.value} />
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">{s.label}</div>
                </motion.div>
              ))}
            </div>
          </section>
        )}

        {/* How it works */}
        <section id="how-it-works" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <motion.div {...fadeUp} className="mx-auto max-w-2xl text-center">
            <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">How it works</h2>
            <p className="mt-3 text-muted-foreground text-pretty">
              Six guided steps from invoice photo to an explainable verification report.
            </p>
          </motion.div>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { icon: FileSearch, title: "Upload invoice", text: "Drag & drop a PDF, JPG or PNG invoice. Files are validated and stored securely." },
              { icon: ScanText, title: "OCR extraction", text: "Image preprocessing and OCR extract fields with confidence scores you can review and correct." },
              { icon: ClipboardCheck, title: "Review fields", text: "Invoice number, dates, product, model, serial and totals — editable before analysis." },
              { icon: Package, title: "Product details", text: "Enter or confirm product info and configure its warranty duration and type." },
              { icon: ListChecks, title: "Verification engine", text: "Deterministic, explainable rules compare invoice vs product — every check shows its evidence." },
              { icon: FileCheck2, title: "Report", text: "Verified, Flagged or Manual Review — with a downloadable branded PDF report." },
            ].map((s, i) => (
              <motion.div
                key={s.title}
                {...stagger(i)}
                whileHover={{ y: -4, transition: { type: "spring", stiffness: 300, damping: 22 } }}
              >
                <Card className="h-full rounded-xl border-border bg-card transition-colors hover:border-primary/40">
                  <CardContent className="p-6">
                    <div className="mb-4 flex items-center justify-between">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 border border-primary/20">
                        <s.icon className="h-5.5 w-5.5 text-primary" />
                      </div>
                      <span className="font-display text-xs font-bold text-muted-foreground/60">0{i + 1}</span>
                    </div>
                    <h3 className="font-display text-base font-semibold">{s.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.text}</p>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        </section>

        {/* Capabilities */}
        <section id="capabilities" className="border-y border-border/60 bg-card/30">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <motion.div {...fadeUp} className="mx-auto max-w-2xl text-center">
              <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Built for confident decisions</h2>
              <p className="mt-3 text-muted-foreground text-pretty">
                A flag is a signal to review — never an accusation. Every result shows its evidence.
              </p>
            </motion.div>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { icon: ListChecks, title: "Explainable verification", text: "11 deterministic checks with expected vs extracted values, confidence and plain-English explanations." },
                { icon: ShieldCheck, title: "Warranty intelligence", text: "Start and expiry dates, remaining days, eligibility and rules per registered product." },
                { icon: Eye, title: "Human-in-the-loop", text: "Correct any OCR field before analysis. Serials unreadable? Enter them manually." },
                { icon: LineChart, title: "Analytics & trends", text: "Live charts of success rates, inconsistencies, category stats and monthly volume." },
                { icon: Database, title: "Product registry", text: "Register products with model/serial numbers and per-product warranty rules." },
                { icon: FlaskConical, title: "Demo mode", text: "Six clearly-labelled demo scenarios — valid, missing-serial, mismatch, expired, duplicate, poor-quality." },
              ].map((s, i) => (
                <motion.div
                  key={s.title}
                  {...stagger(i)}
                  whileHover={{ y: -4, transition: { type: "spring", stiffness: 300, damping: 22 } }}
                >
                  <div className="group h-full rounded-xl border border-border bg-card p-6 transition-all hover:border-primary/40 hover:shadow-lg hover:shadow-primary/5">
                    <s.icon className="h-5.5 w-5.5 text-primary" />
                    <h3 className="mt-4 font-display text-base font-semibold">{s.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.text}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* Technology */}
        <section id="technology" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <motion.div {...fadeUp}>
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-ai/25 bg-ai/10 px-3 py-1.5 text-xs font-semibold text-ai">
                <Cpu className="h-3.5 w-3.5" /> Technology highlights
              </div>
              <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl text-balance">
                A real document-processing pipeline
              </h2>
              <p className="mt-4 text-muted-foreground leading-relaxed text-pretty">
                ClaimCheck AI separates concerns honestly: OCR extracts text with measurable confidence,
                deterministic rules verify consistency, and warranty math is computed — not guessed.
                An optional, clearly-labelled AI provider can assist extraction with your explicit consent.
              </p>
              <ul className="mt-6 space-y-3">
                {[
                  "Field-level OCR confidence scores — you see exactly what the machine read",
                  "Deterministic comparison engine with expected vs extracted evidence",
                  "Duplicate invoice detection and invoice arithmetic checks",
                  "Configurable per-product warranty rules (standard / extended)",
                  "Optional AI-assisted extraction through a provider interface",
                ].map((t) => (
                  <li key={t} className="flex items-start gap-2.5 text-sm">
                    <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span className="text-muted-foreground">{t}</span>
                  </li>
                ))}
              </ul>
            </motion.div>
            <motion.div {...fadeUp} className="transition-delay-100">
              <Card className="rounded-2xl border-border bg-card p-6">
                <div className="flex items-center gap-2 border-b border-border pb-4">
                  <Server className="h-4.5 w-4.5 text-primary" />
                  <span className="font-display text-sm font-bold">Processing pipeline</span>
                </div>
                <div className="space-y-3 py-5">
                  {[
                    ["Invoice image / PDF", "file input", "from-file"],
                    ["Preprocessing — grayscale, denoise, resize", "sharp (OpenCV-equivalent)", "processing"],
                    ["OCR text extraction + confidence", "Tesseract.js / PDF text layer", "ocr"],
                    ["Field structuring & validation", "label rules + sanity checks", "rules"],
                    ["Verification engine", "11 deterministic checks", "rules"],
                    ["Explainable report", "result + evidence + PDF", "report"],
                  ].map(([step, tool, kind], i, arr) => (
                    <div key={step} className="relative">
                      {i < arr.length - 1 && (
                        <span className="absolute left-[15px] top-8 h-4 w-px bg-border" aria-hidden="true" />
                      )}
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-[10px] font-bold text-primary">
                          {i + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium">{step}</div>
                          <div className="text-[11px] text-muted-foreground">{tool}</div>
                        </div>
                        <span
                          className={
                            kind === "ocr" || kind === "report"
                              ? "rounded-full bg-ai/10 border border-ai/25 px-2 py-0.5 text-[10px] font-semibold text-ai"
                              : "rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
                          }
                        >
                          {kind}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="rounded-lg bg-muted/50 px-3.5 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
                  Three possible outcomes —{" "}
                  <span className="font-semibold text-success">Verified</span>,{" "}
                  <span className="font-semibold text-warning">Flagged</span>,{" "}
                  <span className="font-semibold text-muted-foreground">Manual Review</span> — each with full evidence.
                </div>
              </Card>
            </motion.div>
          </div>
        </section>

        {/* Security */}
        <section id="security" className="border-y border-border/60 bg-card/30">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <motion.div {...fadeUp} className="mx-auto max-w-2xl text-center">
              <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Security & privacy, local-first</h2>
              <p className="mt-3 text-muted-foreground text-pretty">
                Your documents stay on your deployment. Nothing is shared without explicit consent.
              </p>
            </motion.div>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { icon: Lock, title: "Private storage", text: "Documents are stored on your deployment and never executed. Deletion removes records and files." },
                { icon: ShieldAlert, title: "Honest AI", text: "No false fraud claims. OCR confidence ≠ fraud probability — results are informational." },
                { icon: Trash2, title: "Right to erase", text: "Delete any verification and its uploaded document in one click, from history." },
                { icon: Sparkles, title: "Consent-gated AI", text: "External AI extraction only runs when you enable it and explicitly consent." },
              ].map((s, i) => (
                <motion.div
                  key={s.title}
                  {...stagger(i)}
                  whileHover={{ y: -4, transition: { type: "spring", stiffness: 300, damping: 22 } }}
                >
                  <div className="h-full rounded-xl border border-border bg-card p-6 text-center">
                    <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-success/10 border border-success/20">
                      <s.icon className="h-5.5 w-5.5 text-success" />
                    </div>
                    <h3 className="font-display text-sm font-semibold">{s.title}</h3>
                    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{s.text}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* Outcome legend */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <motion.div {...fadeUp} className="grid gap-4 md:grid-cols-3">
            {[
              { icon: BadgeCheck, cls: "border-success/30 bg-success/8", iconCls: "text-success", title: "Verified / Matched", text: "Invoice and product details are consistent and the claim is complete." },
              { icon: AlertTriangle, cls: "border-destructive/30 bg-destructive/8", iconCls: "text-destructive", title: "Flagged / Inconsistency", text: "A mismatch was detected (model, serial, totals, duplicate). A flag is not an accusation of fraud." },
              { icon: CircleHelp, cls: "border-warning/30 bg-warning/8", iconCls: "text-warning", title: "Manual Review", text: "Missing information or low OCR confidence — complete the details by hand and re-run." },
            ].map((o) => (
              <div key={o.title} className={`rounded-xl border p-6 ${o.cls}`}>
                <o.icon className={`h-6 w-6 ${o.iconCls}`} />
                <h3 className="mt-3 font-display text-base font-semibold">{o.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{o.text}</p>
              </div>
            ))}
          </motion.div>
        </section>

        {/* CTA */}
        <section className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
          <motion.div
            {...fadeUp}
            className="relative overflow-hidden rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/15 via-card to-ai/10 px-6 py-14 text-center"
          >
            <div className="absolute inset-0 bg-grid bg-grid-fade opacity-60" aria-hidden="true" />
            <div className="relative">
              <h2 className="font-display text-3xl font-bold tracking-tight text-balance sm:text-4xl">
                Smarter Verification. Confident Decisions.
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-muted-foreground text-pretty">
                Run your first verification in under two minutes — sign in, upload an invoice and see the evidence yourself.
              </p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <Button size="lg" onClick={() => navigateTo("verify")} className="h-12 rounded-xl px-7 text-base font-semibold glow-primary">
                  Start Verification <ArrowRight className="ml-1 h-4.5 w-4.5" />
                </Button>
                <Button size="lg" variant="outline" onClick={() => navigateTo("overview")} className="h-12 rounded-xl px-7 text-base">
                  Sign In
                </Button>
              </div>
            </div>
          </motion.div>
        </section>
      </div>

      {/* Footer (sticks to bottom on short pages) */}
      <footer className="mt-auto border-t border-border/60 bg-card/30">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-6 px-4 py-10 sm:px-6 md:flex-row md:justify-between">
          <div className="flex flex-col items-center gap-2 md:items-start">
            <LogoFull size={30} />
            <p className="text-xs text-muted-foreground">Smarter Verification. Confident Decisions.</p>
          </div>
          <nav className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-muted-foreground" aria-label="Footer">
            <a href="#how-it-works" className="transition-colors hover:text-foreground">How it works</a>
            <a href="#capabilities" className="transition-colors hover:text-foreground">Capabilities</a>
            <a href="#technology" className="transition-colors hover:text-foreground">Technology</a>
            <a href="#security" className="transition-colors hover:text-foreground">Security</a>
          </nav>
          <p className="text-[11px] text-muted-foreground/70">
            ClaimCheck AI · local-first warranty intelligence
          </p>
        </div>
      </footer>
    </div>
  );
}
