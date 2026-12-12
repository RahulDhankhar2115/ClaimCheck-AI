"use client";

// ClaimCheck AI — Settings → Security section (account control center).
//  • Password rotation with strength meter + mismatch validation
//    (revokes every other session server-side).
//  • "Your devices" — active session manager: device icon per row, "This
//    device" badge (protected), per-row revoke + "sign out all other devices".
//  • Security activity timeline (icon + color per event type, newest first).
//  • Security posture summary (protections that are always on).

import { useCallback, useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { format, formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import {
  CheckCircle2,
  Clock,
  Fingerprint,
  Gauge,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
  TriangleAlert,
  UserRoundX,
  type LucideIcon,
} from "lucide-react";

import { apiDelete, apiGet, apiPost } from "@/lib/api-client";
import { useAuth } from "@/hooks/use-auth";
import type { SecurityEventDTO, SessionDTO } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : "Request failed";
}

/* ------------------------------------------------------------------ */
/* Security posture                                                    */
/* ------------------------------------------------------------------ */

const PROTECTIONS: { icon: LucideIcon; label: string; note: string }[] = [
  { icon: Lock, label: "scrypt-hashed passwords", note: "16-byte salt, timing-safe verify" },
  { icon: KeyRound, label: "httpOnly session cookies", note: "invisible to JavaScript" },
  { icon: Gauge, label: "Rate-limited sign-in", note: "brute-force throttling" },
  { icon: TriangleAlert, label: "Account lockout", note: "5 fails → 15 min lock" },
  { icon: Fingerprint, label: "No user enumeration", note: "uniform login responses" },
  { icon: ShieldCheck, label: "Full security audit log", note: "every event recorded" },
  { icon: Clock, label: "Idle auto sign-out", note: "30 idle minutes" },
  { icon: CheckCircle2, label: "CSP hardening", note: "clickjacking & injection guards" },
];

function SecurityPostureCard() {
  return (
    <Card className="rounded-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ShieldCheck className="h-4.5 w-4.5 text-ai" /> Security posture
        </CardTitle>
        <CardDescription>
          Every layer below is enforced server-side and cannot be turned off.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid gap-2 sm:grid-cols-2">
          {PROTECTIONS.map((p) => (
            <div
              key={p.label}
              className="flex items-center gap-2.5 rounded-lg border border-border/60 bg-muted/30 px-3 py-2.5"
            >
              <p.icon className="h-4 w-4 shrink-0 text-ai" />
              <div className="min-w-0">
                <div className="text-xs font-semibold">{p.label}</div>
                <div className="truncate text-[11px] text-muted-foreground">{p.note}</div>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Change password                                                     */
/* ------------------------------------------------------------------ */

const STRENGTH_LABELS = ["Weak", "Weak", "Fair", "Good", "Strong", "Strong"] as const;

function scorePassword(pw: string): number {
  if (!pw) return 0;
  const checks = [
    pw.length >= 8,
    pw.length >= 12,
    /[a-z]/.test(pw) && /[A-Z]/.test(pw),
    /\d/.test(pw),
    /[^A-Za-z0-9]/.test(pw),
  ];
  return checks.filter(Boolean).length;
}

function ChangePasswordCard() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const score = scorePassword(next);
  const percent = (score / 5) * 100;
  const strengthLabel = STRENGTH_LABELS[score];
  const strengthBarClass =
    score <= 1 ? "[&>div]:bg-destructive" : score === 2 ? "[&>div]:bg-warning" : score === 3 ? "[&>div]:bg-electric" : "[&>div]:bg-success";

  const mismatch = confirm.length > 0 && confirm !== next;
  const meetsPolicy = next.length >= 8 && /[a-zA-Z]/.test(next) && /\d/.test(next);
  const canSubmit = current.length > 0 && next.length > 0 && confirm.length > 0 && meetsPolicy && !mismatch && !busy;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!current || !next) {
      setError("Fill in your current and new password.");
      return;
    }
    if (!meetsPolicy) {
      setError("New password: at least 8 characters with letters and numbers.");
      return;
    }
    if (next !== confirm) {
      setError("The confirmation does not match the new password.");
      return;
    }
    setBusy(true);
    try {
      await apiPost("/api/auth/change-password", { currentPassword: current, newPassword: next });
      toast.success("Password changed", {
        description: "Every other signed-in session was revoked automatically.",
      });
      setCurrent("");
      setNext("");
      setConfirm("");
    } catch (err) {
      setError(errorMessage(err));
      toast.error("Password change failed", { description: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="rounded-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <KeyRound className="h-4.5 w-4.5 text-primary" /> Change password
        </CardTitle>
        <CardDescription>
          Rotating your password signs out every session except this one.
        </CardDescription>
      </CardHeader>
      <form onSubmit={submit} noValidate>
        <CardContent className="space-y-3.5">
          <div className="grid gap-1.5">
            <Label htmlFor="pw-current">Current password</Label>
            <Input
              id="pw-current"
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              disabled={busy}
              className="h-10"
              maxLength={128}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pw-new">New password</Label>
            <Input
              id="pw-new"
              type="password"
              autoComplete="new-password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              disabled={busy}
              className="h-10"
              maxLength={128}
              aria-describedby={next ? "pw-strength" : undefined}
            />
            {next && (
              <div id="pw-strength" className="grid gap-1.5 pt-1">
                <Progress value={percent} className={cn("h-1.5", strengthBarClass)} />
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-muted-foreground">
                    Use 12+ characters with upper/lower case, a number and a symbol.
                  </span>
                  <span
                    className={cn(
                      "font-semibold",
                      score <= 1 ? "text-destructive" : score === 2 ? "text-warning" : score >= 4 ? "text-success" : "text-electric"
                    )}
                  >
                    {strengthLabel}
                  </span>
                </div>
              </div>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pw-confirm">Confirm new password</Label>
            <Input
              id="pw-confirm"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              disabled={busy}
              className="h-10"
              maxLength={128}
              aria-invalid={mismatch}
            />
            {mismatch && (
              <p role="alert" className="text-xs text-destructive">
                The confirmation does not match the new password.
              </p>
            )}
          </div>
          {error && (
            <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          )}
        </CardContent>
        <CardFooter className="justify-end border-t border-border">
          <Button type="submit" size="sm" className="h-10" disabled={!canSubmit}>
            {busy && <Loader2 className="animate-spin" />}
            {busy ? "Updating…" : "Update password"}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Your devices (active sessions)                                      */
/* ------------------------------------------------------------------ */

/** Device icon from the server-parsed browser/OS labels. */
function deviceIconFor(session: SessionDTO): LucideIcon {
  const os = session.os.toLowerCase();
  const browser = session.browser.toLowerCase();
  if (os.includes("ios") && (browser.includes("safari") || os.includes("ipad"))) {
    return os.includes("ipad") || /ipad/.test(browser) ? Tablet : Smartphone;
  }
  if (os.includes("ios") || os.includes("android")) return Smartphone;
  if (os.includes("ipad")) return Tablet;
  return Monitor;
}

function DevicesCard() {
  const [sessions, setSessions] = useState<SessionDTO[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [signingOutAll, setSigningOutAll] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await apiGet<{ sessions: SessionDTO[] }>("/api/auth/sessions");
      setSessions(data.sessions);
    } catch {
      setSessions([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const others = sessions?.filter((s) => !s.current) ?? [];

  const revoke = async (id: string) => {
    setBusyId(id);
    try {
      await apiDelete(`/api/auth/sessions/${id}`);
      setSessions((prev) => prev?.filter((s) => s.id !== id) ?? null);
      toast.success("Device signed out", { description: "That session was revoked." });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const signOutAllOthers = async () => {
    if (others.length === 0) return;
    setSigningOutAll(true);
    const results = await Promise.allSettled(
      others.map((s) => apiDelete(`/api/auth/sessions/${s.id}`))
    );
    const revoked = results.filter((r) => r.status === "fulfilled").length;
    const failed = results.length - revoked;
    if (revoked > 0) {
      toast.success(`Signed out ${revoked} other ${revoked === 1 ? "device" : "devices"}`);
    }
    if (failed > 0) {
      toast.error(`Could not revoke ${failed} ${failed === 1 ? "session" : "sessions"}`);
    }
    setSigningOutAll(false);
    void load();
  };

  return (
    <Card className="rounded-xl">
      <CardHeader className="flex-row items-start justify-between space-y-0">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-base">
            <Monitor className="h-4.5 w-4.5 text-primary" /> Your devices
          </CardTitle>
          <CardDescription>
            Devices currently signed in to your account. The current one is protected.
          </CardDescription>
        </div>
        <Button variant="outline" size="icon" className="size-8" onClick={() => void load()} aria-label="Refresh device list">
          <RefreshCw className="h-3.5 w-3.5" />
        </Button>
      </CardHeader>
      <CardContent>
        {!sessions && (
          <div className="space-y-2">
            {[0, 1].map((i) => <div key={i} className="h-16 animate-pulse rounded-lg bg-muted" />)}
          </div>
        )}
        {sessions && sessions.length === 0 && (
          <p className="py-4 text-center text-sm text-muted-foreground">No active sessions.</p>
        )}
        <div className="max-h-96 space-y-2 overflow-y-auto scrollbar-thin pr-1">
          <AnimatePresence initial={false}>
            {sessions?.map((s) => {
              const Icon = deviceIconFor(s);
              return (
                <motion.div
                  layout
                  key={s.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: -12 }}
                  className="flex min-h-16 items-center gap-3 rounded-lg border border-border/60 bg-muted/30 p-3 transition-colors hover:border-primary/30"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold">
                      <span>{s.browser} · {s.os}</span>
                      {s.current && (
                        <Badge variant="outline" className="border-success/40 bg-success/10 px-1.5 py-0 text-[10px] font-bold uppercase tracking-wide text-success">
                          This device
                        </Badge>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                      <span title={format(new Date(s.lastSeenAt), "d MMM yyyy, HH:mm")}>
                        Last seen {formatDistanceToNow(new Date(s.lastSeenAt), { addSuffix: true })}
                      </span>
                      {" · IP "}
                      {s.ip}
                      <span className="hidden sm:inline">
                        {" · signed in "}
                        {format(new Date(s.createdAt), "d MMM yyyy, HH:mm")}
                      </span>
                    </div>
                  </div>
                  {!s.current ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-10 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      disabled={busyId === s.id || signingOutAll}
                      onClick={() => void revoke(s.id)}
                    >
                      {busyId === s.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                      <span className="hidden sm:inline">Revoke</span>
                    </Button>
                  ) : (
                    <span className="shrink-0 pr-1 text-[11px] text-muted-foreground" title="This session cannot be revoked from here">
                      Protected
                    </span>
                  )}
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
        {sessions && others.length > 0 && (
          <div className="mt-3 flex flex-col items-stretch gap-2 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              {others.length} other {others.length === 1 ? "device" : "devices"} signed in.
            </p>
            <Button
              variant="outline"
              size="sm"
              className="h-10 text-destructive hover:bg-destructive/10 hover:text-destructive"
              disabled={signingOutAll}
              onClick={() => void signOutAllOthers()}
            >
              {signingOutAll ? <Loader2 className="animate-spin" /> : <LogOut className="h-3.5 w-3.5" />}
              {signingOutAll ? "Signing out…" : "Sign out all other devices"}
            </Button>
          </div>
        )}
        {sessions && others.length === 0 && sessions.length > 0 && (
          <p className="mt-3 border-t border-border pt-3 text-center text-[11px] text-muted-foreground">
            Only this device is signed in. Sign-ins from other devices will appear here.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Security activity timeline                                          */
/* ------------------------------------------------------------------ */

interface EventMeta {
  label: string;
  icon: LucideIcon;
  iconClass: string;
}

const EVENT_META: Record<string, EventMeta> = {
  "login.success": { label: "Signed in", icon: LogIn, iconClass: "text-success bg-success/12" },
  "login.failed": { label: "Failed sign-in attempt", icon: TriangleAlert, iconClass: "text-destructive bg-destructive/12" },
  "login.locked": { label: "Account locked", icon: UserRoundX, iconClass: "text-destructive bg-destructive/12" },
  logout: { label: "Signed out", icon: LogOut, iconClass: "text-muted-foreground bg-muted" },
  register: { label: "Account created", icon: ShieldCheck, iconClass: "text-ai bg-ai/12" },
  "password.changed": { label: "Password changed", icon: KeyRound, iconClass: "text-primary bg-primary/12" },
  "session.revoked": { label: "Session revoked", icon: Lock, iconClass: "text-muted-foreground bg-muted" },
  "rate.limited": { label: "Rate limit triggered", icon: Gauge, iconClass: "text-warning bg-warning/12" },
  "account.delete.denied": { label: "Account deletion denied", icon: UserRoundX, iconClass: "text-warning bg-warning/12" },
  "account.deleted": { label: "Account deleted", icon: Trash2, iconClass: "text-destructive bg-destructive/12" },
};

function ActivityTimelineCard() {
  const { user } = useAuth();
  const [events, setEvents] = useState<SecurityEventDTO[] | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiGet<{ events: SecurityEventDTO[] }>("/api/auth/events?limit=50");
      setEvents(data.events);
    } catch {
      setEvents([]);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return (
    <Card className="rounded-xl">
      <CardHeader className="flex-row items-start justify-between space-y-0">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-base">
            <Fingerprint className="h-4.5 w-4.5 text-primary" /> Recent security activity
          </CardTitle>
          <CardDescription>
            Security events for {user?.email ?? "your account"} — newest first.
          </CardDescription>
        </div>
        <Button variant="outline" size="icon" className="size-8" onClick={() => void load()} aria-label="Refresh activity">
          <RefreshCw className="h-3.5 w-3.5" />
        </Button>
      </CardHeader>
      <CardContent>
        {!events && (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-muted" />)}
          </div>
        )}
        {events && events.length === 0 && (
          <p className="py-4 text-center text-sm text-muted-foreground">No security events recorded yet.</p>
        )}
        <div className="max-h-96 overflow-y-auto scrollbar-thin pr-1">
          <ol className="relative space-y-1 pl-0">
            <span
              className="absolute top-3 bottom-3 left-[19px] w-px bg-border"
              aria-hidden="true"
            />
            {events?.map((ev, i) => {
              const meta = EVENT_META[ev.type] ?? {
                label: ev.type,
                icon: Fingerprint,
                iconClass: "text-muted-foreground bg-muted",
              };
              return (
                <motion.li
                  key={ev.id}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: Math.min(i * 0.03, 0.3) }}
                  className="relative flex items-center gap-3 rounded-lg px-2.5 py-2 transition-colors hover:bg-muted/40"
                >
                  <span className={cn("z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-card", meta.iconClass)}>
                    <meta.icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold">{meta.label}</div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      <span title={format(new Date(ev.createdAt), "d MMM yyyy, HH:mm")}>
                        {formatDistanceToNow(new Date(ev.createdAt), { addSuffix: true })}
                      </span>
                      {" · IP "}
                      {ev.ip}
                    </div>
                  </div>
                </motion.li>
              );
            })}
          </ol>
        </div>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Section                                                             */
/* ------------------------------------------------------------------ */

export function SecuritySection() {
  return (
    <div className="grid gap-4 sm:gap-6">
      <div className="grid gap-4 sm:gap-6 xl:grid-cols-2">
        <ChangePasswordCard />
        <DevicesCard />
      </div>
      <ActivityTimelineCard />
      <SecurityPostureCard />
    </div>
  );
}
