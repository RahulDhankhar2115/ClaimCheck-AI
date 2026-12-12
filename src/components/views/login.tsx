"use client";

// ClaimCheck AI — animated authentication screen.
// Split layout: brand showcase (floating orbs, animated counters, feature
// stagger) + auth card (animated tabs, live password strength, shake-on-error,
// success morph). A sticky footer keeps the page anchored on tall viewports.

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, animate, motion, useInView } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  FileCheck,
  Gauge,
  Loader2,
  Lock,
  LockKeyhole,
  Mail,
  Radar,
  ScanLine,
  ShieldCheck,
  TriangleAlert,
  UserRound,
} from "lucide-react";
import { LogoFull, LogoMark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ThemeToggle } from "@/components/app-shell/theme-toggle";
import { useAuth } from "@/hooks/use-auth";
import { navigateTo } from "@/lib/hash-router";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Small utilities                                                     */
/* ------------------------------------------------------------------ */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : "Something went wrong. Please try again.";
}

/** 0..4 password strength — mirrors the server policy. */
function pwScore(pw: string): number {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return Math.min(4, s);
}

const STRENGTH_META = [
  { label: "", bar: "bg-border" },
  { label: "Weak", bar: "bg-destructive/80" },
  { label: "Fair", bar: "bg-warning/80" },
  { label: "Good", bar: "bg-electric/80" },
  { label: "Strong", bar: "bg-success" },
];

/* ------------------------------------------------------------------ */
/* Decorative pieces                                                   */
/* ------------------------------------------------------------------ */

function Orb({ className, duration = 9, delay = 0, drift = 26 }: { className?: string; duration?: number; delay?: number; drift?: number }) {
  return (
    <motion.div
      aria-hidden
      // transform-gpu + will-change promote each orb to its own composited
      // layer so the (expensive) blur is rasterized once and the drift then
      // animates the layer transform instead of re-blurring every frame.
      className={cn("pointer-events-none absolute rounded-full blur-3xl will-change-transform", className)}
      initial={false}
      animate={{ x: [0, drift, 0, -drift, 0], y: [0, -drift * 0.8, 0, drift * 0.6, 0] }}
      transition={{ duration, delay, repeat: Infinity, ease: "easeInOut" }}
    />
  );
}

function Backdrop() {
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden">
      <Orb className="left-[-120px] top-[-140px] h-[430px] w-[430px] bg-primary/25" duration={11} />
      <Orb className="bottom-[-140px] right-[-90px] h-[380px] w-[380px] bg-ai/20" duration={13} delay={1.2} />
      <Orb className="right-[16%] top-[22%] h-[200px] w-[200px] bg-electric/15" duration={9} delay={0.6} drift={34} />
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(128,128,128,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(128,128,128,0.06) 1px, transparent 1px)",
          backgroundSize: "44px 44px",
          maskImage: "radial-gradient(ellipse 90% 80% at 50% 40%, black 55%, transparent 100%)",
          WebkitMaskImage: "radial-gradient(ellipse 90% 80% at 50% 40%, black 55%, transparent 100%)",
        }}
      />
    </div>
  );
}

/** Animated number that counts up when scrolled into view. */
function StatCounter({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  useEffect(() => {
    if (!inView || !ref.current) return;
    const controls = animate(0, value, {
      duration: 1.5,
      ease: "easeOut",
      onUpdate: (v) => {
        if (ref.current) ref.current.textContent = v.toFixed(decimals);
      },
    });
    return () => controls.stop();
  }, [inView, value, decimals]);
  return <span ref={ref} className="tabular-nums">0</span>;
}

/* ------------------------------------------------------------------ */
/* Field components                                                    */
/* ------------------------------------------------------------------ */

function FieldShell({
  icon: Icon,
  label,
  htmlFor,
  children,
  trailing,
}: {
  icon: typeof Mail;
  label: string;
  htmlFor: string;
  children: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="text-xs font-medium text-foreground/80">
        {label}
      </label>
      <div className="group relative">
        <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-primary" />
        {children}
        {trailing}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Main view                                                           */
/* ------------------------------------------------------------------ */

type Mode = "login" | "register";

export function LoginView() {
  const { setupRequired, login, register, adoptUser } = useAuth();
  const [tab, setTab] = useState<Mode>("login");
  // First-run deployments force setup mode; otherwise the user picks the tab.
  const mode: Mode = setupRequired ? "register" : tab;
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [capsOn, setCapsOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorTick, setErrorTick] = useState(0);

  const strength = useMemo(() => pwScore(password), [password]);
  const isRegister = mode === "register";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || success) return;
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Enter your email and password to continue.");
      setErrorTick((t) => t + 1);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Enter a valid email address.");
      setErrorTick((t) => t + 1);
      return;
    }
    if (isRegister && password.length < 8) {
      setError("Password must be at least 8 characters.");
      setErrorTick((t) => t + 1);
      return;
    }
    if (isRegister && !(/[a-zA-Z]/.test(password) && /\d/.test(password))) {
      setError("Password needs at least one letter and one number.");
      setErrorTick((t) => t + 1);
      return;
    }

    setBusy(true);
    try {
      const user = isRegister
        ? await register(name.trim(), trimmedEmail, password)
        : await login(trimmedEmail, password);
      setBusy(false);
      setSuccess(true);
      await sleep(700); // let the success state breathe before swapping views
      adoptUser(user);
    } catch (err) {
      setBusy(false);
      const msg = err instanceof ApiError ? err.message : errorMessage(err);
      setError(msg);
      setErrorTick((t) => t + 1);
    }
  }

  const submitLabel = isRegister ? "Create your account" : "Sign in securely";

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-background text-foreground">
      <Backdrop />
      <div className="absolute left-4 top-4 z-20 sm:left-6 sm:top-6">
        <Button
          variant="outline"
          size="icon"
          onClick={() => navigateTo("landing")}
          aria-label="Back to home"
          title="Back to home"
          className="h-10 w-10 rounded-xl border-border/60 bg-card/50 backdrop-blur-sm"
        >
          <ArrowLeft className="h-4.5 w-4.5" />
        </Button>
      </div>
      <div className="absolute right-4 top-4 z-20 sm:right-6 sm:top-6">
        <ThemeToggle />
      </div>

      <main className="relative z-10 flex flex-1 items-stretch">
        {/* ---------------- Brand showcase (desktop) ---------------- */}
        <aside className="hidden w-[46%] flex-col justify-center border-r border-border/70 px-10 py-12 lg:flex xl:px-16">
          <motion.div
            initial="hidden"
            animate="show"
            variants={{ hidden: {}, show: { transition: { staggerChildren: 0.08, delayChildren: 0.1 } } }}
            className="max-w-xl"
          >
            <motion.div variants={{ hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0 } }}>
              <LogoFull size={34} />
            </motion.div>

            <motion.p
              variants={{ hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0 } }}
              className="mt-10 text-[11px] font-semibold uppercase tracking-[0.22em] text-primary"
            >
              Secure local deployment
            </motion.p>
            <motion.h1
              variants={{ hidden: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0 } }}
              className="mt-3 font-display text-4xl font-extrabold leading-[1.08] tracking-tight xl:text-[2.9rem]"
            >
              Every claim you make,
              <br />
              <span className="bg-gradient-to-r from-primary via-electric to-ai bg-clip-text text-transparent">
                verified &amp; protected.
              </span>
            </motion.h1>
            <motion.p
              variants={{ hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0 } }}
              className="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground"
            >
              Sign in to your private vault — from phones to vehicles, jewellery to farm machinery,
              every purchase document is read, cross-checked and turned into claim-ready evidence,
              sealed behind bank-grade account security.
            </motion.p>

            {/* Feature stagger */}
            <motion.ul variants={{ hidden: {}, show: { transition: { staggerChildren: 0.1 } } }} className="mt-10 space-y-4">
              {[
                {
                  icon: ScanLine,
                  title: "Any document, any item",
                  text: "Invoices, RCs, insurance policies, jewellery bills — OCR reads them and validates IMEI, chassis VIN, hallmark HUID, GSTIN and more.",
                },
                {
                  icon: ShieldCheck,
                  title: "Bank-grade account security",
                  text: "scrypt-hashed passwords, lockouts, rate-limited sign-in and a full audit trail.",
                },
                {
                  icon: Radar,
                  title: "Warranty expiry radar",
                  text: "Live status, alerts and claim-ready evidence for every item you own — 19 categories covered.",
                },
              ].map((f) => (
                <motion.li
                  key={f.title}
                  variants={{ hidden: { opacity: 0, x: -18 }, show: { opacity: 1, x: 0 } }}
                  className="group flex gap-4 rounded-xl border border-border/60 bg-card/50 p-4 backdrop-blur-sm transition-colors hover:border-primary/40"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary transition-transform group-hover:scale-110">
                    <f.icon className="h-5 w-5" />
                  </span>
                  <div>
                    <div className="text-sm font-semibold">{f.title}</div>
                    <div className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{f.text}</div>
                  </div>
                </motion.li>
              ))}
            </motion.ul>

            {/* Animated stats */}
            <motion.div
              variants={{ hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0 } }}
              className="mt-10 grid grid-cols-3 gap-4"
            >
              {[
                { value: 99.2, decimals: 1, suffix: "%", label: "field accuracy" },
                { value: 6, decimals: 0, suffix: "s", label: "median verification" },
                { value: 0, decimals: 0, suffix: "", label: "cloud uploads" },
              ].map((s) => (
                <div key={s.label} className="rounded-xl border border-border/60 bg-card/50 px-4 py-3 backdrop-blur-sm">
                  <div className="font-display text-2xl font-extrabold tabular-nums">
                    <StatCounter value={s.value} decimals={s.decimals} />
                    <span className="text-primary">{s.suffix}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">{s.label}</div>
                </div>
              ))}
            </motion.div>

            {/* Security pillars */}
            <motion.div
              variants={{ hidden: { opacity: 0 }, show: { opacity: 1 } }}
              className="mt-10 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground"
            >
              {["scrypt hashing", "httpOnly sessions", "rate-limited sign-in", "audit trail"].map((chip) => (
                <span key={chip} className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card/60 px-2.5 py-1 backdrop-blur-sm">
                  <LockKeyhole className="h-3 w-3 text-ai" />
                  {chip}
                </span>
              ))}
            </motion.div>
          </motion.div>
        </aside>

        {/* ---------------- Auth card ---------------- */}
        <section className="relative flex flex-1 items-center justify-center px-5 py-12 sm:px-8">
          <motion.div
            initial="hidden"
            animate="show"
            variants={{ hidden: {}, show: { transition: { staggerChildren: 0.07 } } }}
            className="w-full max-w-md"
          >
            {/* Compact brand header (mobile + tablets) */}
            <motion.div variants={{ hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0 } }} className="mb-8 flex flex-col items-center gap-3 text-center lg:hidden">
              <LogoMark size={44} className="drop-shadow" />
              <div className="font-display text-lg font-extrabold tracking-tight">
                ClaimCheck <span className="text-ai">AI</span>
              </div>
              <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
                Your private warranty vault — sign in to continue.
              </p>
            </motion.div>

            <motion.div
              variants={{
                hidden: { opacity: 0, y: 28, scale: 0.98 },
                show: {
                  opacity: 1,
                  y: 0,
                  scale: 1,
                  transition: { type: "spring", stiffness: 260, damping: 24 },
                },
              }}
              className="rounded-2xl border border-border/80 bg-card/85 shadow-xl shadow-black/10 backdrop-blur-xl"
            >
              {/* Tabs */}
              <div className="border-b border-border/70 px-7 pb-5 pt-7">
                {setupRequired ? (
                  <div className="flex h-10 items-center gap-2 rounded-lg bg-primary/10 px-3 text-sm font-semibold text-primary">
                    <ShieldCheck className="h-4.5 w-4.5 shrink-0" />
                    First run — set up your owner account
                  </div>
                ) : (
                  <>
                    <div className="relative grid grid-cols-2 rounded-xl bg-muted/80 p-1" role="tablist" aria-label="Authentication mode">
                      {(["login", "register"] as Mode[]).map((m) => {
                        const active = mode === m;
                        return (
                          <button
                            key={m}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => {
                              if (!busy && !success && m !== mode) {
                                setTab(m);
                                setError(null);
                              }
                            }}
                            className={cn(
                              "relative rounded-lg py-2 text-sm font-medium transition-colors",
                              active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                            )}
                          >
                            {active && (
                              <motion.span
                                layoutId="auth-tab-pill"
                                className="absolute inset-0 rounded-lg border border-border/60 bg-card shadow-sm"
                                transition={{ type: "spring", bounce: 0.25, duration: 0.5 }}
                              />
                            )}
                            <span className="relative z-10">{m === "login" ? "Sign in" : "Create account"}</span>
                          </button>
                        );
                      })}
                    </div>
                    {!isRegister && (
                      <p className="mt-3 text-center text-[11px] text-muted-foreground">
                        Welcome back — your workspace stays private to your account, on any device.
                      </p>
                    )}
                    {isRegister && (
                      <p className="mt-3 text-center text-[11px] text-muted-foreground">
                        New here? Create an account — your invoices, products and reports stay private to you.
                      </p>
                    )}
                  </>
                )}
              </div>

              {/* Form */}
              <form onSubmit={handleSubmit} noValidate className="space-y-4 px-7 pb-7 pt-5">
                {/* Error banner (shakes on each new error) */}
                <AnimatePresence initial={false}>
                  {error && (
                    <motion.div
                      key={errorTick}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1, x: [0, -10, 10, -6, 6, -2, 0] }}
                      exit={{ opacity: 0, height: 0, marginTop: 0, overflow: "hidden" }}
                      transition={{ duration: 0.45 }}
                      role="alert"
                      className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs leading-relaxed text-destructive"
                    >
                      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{error}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                {isRegister && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <FieldShell icon={UserRound} label="Your name" htmlFor="auth-name">
                      <Input
                        id="auth-name"
                        autoComplete="name"
                        placeholder="Alex Sharma"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        disabled={busy || success}
                        className="h-11 rounded-lg pl-10"
                        maxLength={80}
                      />
                    </FieldShell>
                  </motion.div>
                )}

                <motion.div variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } }}>
                  <FieldShell icon={Mail} label="Email" htmlFor="auth-email">
                    <Input
                      id="auth-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      disabled={busy || success}
                      aria-invalid={Boolean(error)}
                      className="h-11 rounded-lg pl-10"
                      maxLength={200}
                      autoFocus
                    />
                  </FieldShell>
                </motion.div>

                <motion.div variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } }}>
                  <FieldShell
                    icon={Lock}
                    label="Password"
                    htmlFor="auth-password"
                    trailing={
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                        tabIndex={-1}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    }
                  >
                    <Input
                      id="auth-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete={isRegister ? "new-password" : "current-password"}
                      placeholder={isRegister ? "At least 8 characters, letters + numbers" : "Your account password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onKeyUp={(e) => setCapsOn(e.getModifierState?.("CapsLock") ?? false)}
                      onKeyDown={(e) => setCapsOn(e.getModifierState?.("CapsLock") ?? false)}
                      disabled={busy || success}
                      aria-invalid={Boolean(error)}
                      className="h-11 rounded-lg pl-10 pr-11"
                      maxLength={128}
                    />
                  </FieldShell>

                  <AnimatePresence>
                    {capsOn && (
                      <motion.p
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        className="mt-1.5 inline-flex items-center gap-1.5 rounded-md bg-warning/10 px-2 py-1 text-[11px] font-medium text-warning"
                      >
                        <Gauge className="h-3 w-3" /> Caps Lock is on
                      </motion.p>
                    )}
                  </AnimatePresence>

                  {/* Live password strength (register mode) */}
                  <AnimatePresence>
                    {isRegister && password.length > 0 && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        className="mt-2.5 overflow-hidden"
                        aria-live="polite"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-muted-foreground">Password strength</span>
                          <span className={cn("font-semibold", strength >= 3 ? "text-success" : strength === 2 ? "text-electric" : "text-destructive")}>
                            {STRENGTH_META[strength].label}
                          </span>
                        </div>
                        <div className="mt-1.5 flex gap-1.5">
                          {[1, 2, 3, 4].map((seg) => (
                            <motion.span
                              key={seg}
                              className={cn("h-1.5 flex-1 rounded-full transition-colors", seg <= strength ? STRENGTH_META[strength].bar : "bg-border")}
                              initial={false}
                              animate={{ scaleX: seg <= strength ? 1 : 0.35 }}
                              style={{ originX: 0 }}
                              transition={{ type: "spring", stiffness: 300, damping: 20 }}
                            />
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>

                {/* Submit */}
                <motion.div variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } }}>
                  <Button
                    type="submit"
                    size="lg"
                    disabled={busy || success}
                    className={cn(
                      "group relative h-11 w-full overflow-hidden rounded-lg text-sm font-semibold",
                      success && "bg-success text-success-foreground hover:bg-success"
                    )}
                  >
                    {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                    {!busy && success && (
                      <motion.span
                        initial={{ scale: 0.4, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ type: "spring", stiffness: 400, damping: 18 }}
                        className="inline-flex items-center gap-2"
                      >
                        <Check className="h-4 w-4" /> Access granted
                      </motion.span>
                    )}
                    {!busy && !success && (
                      <span className="inline-flex items-center gap-2">
                        {submitLabel}
                        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                      </span>
                    )}
                    {busy && <span>{isRegister ? "Creating account…" : "Verifying…"}</span>}
                  </Button>
                </motion.div>

                <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-muted-foreground">
                  <Lock className="h-3 w-3 text-ai" />
                  scrypt-hashed · httpOnly session · rate-limited · audit-logged
                </p>
              </form>
            </motion.div>

            {/* Trust chips under the card */}
            <motion.div
              variants={{ hidden: { opacity: 0 }, show: { opacity: 1 } }}
              className="mt-6 grid grid-cols-3 gap-2"
            >
              {[
                { icon: LockKeyhole, label: "httpOnly sessions" },
                { icon: Gauge, label: "Rate-limited" },
                { icon: FileCheck, label: "Audit trail" },
              ].map((c) => (
                <div
                  key={c.label}
                  className="flex flex-col items-center gap-1.5 rounded-lg border border-border/60 bg-card/40 px-2 py-3 text-center backdrop-blur-sm"
                >
                  <c.icon className="h-4 w-4 text-ai" />
                  <span className="text-[10.5px] leading-tight text-muted-foreground">{c.label}</span>
                </div>
              ))}
            </motion.div>
          </motion.div>
        </section>
      </main>

      {/* Sticky footer */}
      <footer className="relative z-10 mt-auto border-t border-border/60 bg-background/70 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-3 text-[11px] text-muted-foreground">
          <span>© {new Date().getFullYear()} ClaimCheck AI</span>
          <span aria-hidden>·</span>
          <span>Your data never leaves this device</span>
          <span aria-hidden>·</span>
          <span>Session ends automatically after 30 idle minutes</span>
        </div>
      </footer>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Loading splash shown while the session state resolves               */
/* ------------------------------------------------------------------ */

export function AuthSplash() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background">
      <motion.div
        initial={{ scale: 0.85, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 220, damping: 16 }}
        className="relative"
      >
        <motion.span
          className="absolute inset-0 rounded-full border border-primary/30"
          animate={{ scale: [1, 1.35], opacity: [0.6, 0] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: "easeOut" }}
        />
        <LogoMark size={52} />
      </motion.div>
      <div className="flex flex-col items-center gap-2">
        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
          Securing your session…
        </div>
      </div>
    </div>
  );
}
