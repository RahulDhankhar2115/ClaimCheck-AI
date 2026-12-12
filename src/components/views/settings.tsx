"use client";

// ClaimCheck AI — Settings view: the multi-user Account Control Center.
//  • Overview (account hero + live workspace stats + privacy notice).
//  • Profile / Appearance / Notifications / AI consent / Warranty defaults.
//  • Security (password, devices, activity) — see src/components/settings/.
//  • Data & storage + Danger zone (account deletion) — see settings/data-section.
//  • Help & About (shortcuts + about) — see settings/shortcuts-about.
// Layout: icon sidebar on lg+ (sticky), horizontal scrollable pill rail on mobile
// (sticky under the topbar). Deep-links via #/settings?tab=<section> are kept.

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import {
  BadgeCheck,
  Bell,
  Check,
  CircleUser,
  Database,
  Keyboard,
  Lock,
  Loader2,
  Palette,
  RefreshCw,
  Settings as SettingsIcon,
  Sparkles,
  TriangleAlert,
  UserRound,
  type LucideIcon,
} from "lucide-react";

import { apiPut } from "@/lib/api-client";
import { useApi } from "@/hooks/use-api";
import { useUiPrefs } from "@/hooks/use-ui-prefs";
import { useHashRoute } from "@/lib/hash-router";
import { useAuth } from "@/hooks/use-auth";
import type { AppSettings } from "@/lib/types";
import { EmptyState } from "@/components/shared/empty-state";
import { OverviewSection, initialsOf } from "@/components/settings/overview-section";
import { SecuritySection } from "@/components/settings/security-section";
import { DataSection, DangerZone } from "@/components/settings/data-section";
import { ShortcutsAboutSection } from "@/components/settings/shortcuts-about";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : "Request failed";
}

/** Hydration-safe mounted flag (server snapshot false, client true). */
const emptySubscribe = () => () => {};
function useMounted() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

/** Local draft state with dirty tracking against a persisted value.
 *  When the persisted value changes externally the draft is reset to match
 *  (render-phase adjustment per React docs — no effects, no render-time refs). */
function useSectionDraft<T>(value: T) {
  const [pair, setPair] = useState<{ value: T; draft: T }>(() => ({
    value,
    draft: value,
  }));
  const serialized = JSON.stringify(value);
  if (JSON.stringify(pair.value) !== serialized) {
    setPair({ value, draft: value });
  }
  const setDraft = (draft: T) => setPair((p) => ({ ...p, draft }));
  const dirty = JSON.stringify(pair.draft) !== serialized;
  const [busy, setBusy] = useState(false);
  return { draft: pair.draft, setDraft, dirty, busy, setBusy };
}

function SaveButton({
  disabled,
  busy,
  onClick,
}: {
  disabled: boolean;
  busy: boolean;
  onClick: () => void;
}) {
  return (
    <Button size="sm" className="h-10" disabled={disabled} onClick={onClick}>
      {busy && <Loader2 className="animate-spin" />}
      {busy ? "Saving…" : "Save changes"}
    </Button>
  );
}

function SwitchRow({
  id,
  title,
  description,
  checked,
  onCheckedChange,
}: {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="grid gap-0.5">
        <Label htmlFor={id} className="text-sm font-medium">
          {title}
        </Label>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}

/** Deep partial patch accepted by PUT /api/settings (server merges sections). */
type SettingsPatch = {
  profile?: Partial<AppSettings["profile"]>;
  theme?: AppSettings["theme"];
  notifications?: Partial<AppSettings["notifications"]>;
  ai?: Partial<AppSettings["ai"]>;
  warrantyDefaults?: Partial<AppSettings["warrantyDefaults"]>;
  data?: Partial<AppSettings["data"]>;
};

type SavePartial = (
  partial: SettingsPatch,
  opts?: { silent?: boolean }
) => Promise<boolean>;

/* ------------------------------------------------------------------ */
/* Profile                                                             */
/* ------------------------------------------------------------------ */

function ProfileSection({ value, onSave }: { value: AppSettings["profile"]; onSave: SavePartial }) {
  const { user } = useAuth();
  const { draft, setDraft, dirty, busy, setBusy } = useSectionDraft({ name: value.name });
  const [error, setError] = useState<string | null>(null);
  // The sign-in identity comes from the live session (authoritative).
  const email = user?.email ?? value.email;

  const save = async () => {
    const name = draft.name.trim();
    if (!name) {
      setError("Name is required.");
      return;
    }
    setError(null);
    setBusy(true);
    await onSave({ profile: { name } });
    setBusy(false);
  };

  return (
    <Card className="rounded-xl">
      <CardHeader>
        <CardTitle className="font-display text-base">Profile</CardTitle>
        <CardDescription>How you are identified on reports and notifications.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="settings-name">Name</Label>
          <Input
            id="settings-name"
            value={draft.name}
            aria-invalid={!!error}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            placeholder="e.g. Alex Chen"
            className="h-10"
            maxLength={80}
          />
          {error && <p className="text-xs text-destructive">{error}</p>}
          {!error && (
            <p className="text-xs text-muted-foreground">
              Shown on reports, exports and notifications.
            </p>
          )}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="settings-email">Email (sign-in identity)</Label>
          <div className="relative">
            <Input
              id="settings-email"
              value={email}
              readOnly
              tabIndex={-1}
              aria-readonly="true"
              className="h-10 cursor-not-allowed pr-10 text-muted-foreground"
            />
            <Lock
              className="pointer-events-none absolute top-1/2 right-3 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Your email is your sign-in identity and cannot be changed here.
          </p>
        </div>
      </CardContent>
      <CardFooter className="justify-end border-t border-border">
        <SaveButton disabled={!dirty || busy} busy={busy} onClick={save} />
      </CardFooter>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Appearance                                                          */
/* ------------------------------------------------------------------ */

type ThemeMode = AppSettings["theme"];

const THEME_CARDS: { value: ThemeMode; label: string; hint: string }[] = [
  { value: "light", label: "Light", hint: "Warm-white surfaces, coral accents" },
  { value: "dark", label: "Dark", hint: "Graphite surfaces, glowing coral" },
  { value: "system", label: "System", hint: "Follows your device setting" },
];

/** Decorative mini app-preview used on the theme cards. */
function ThemePreview({ mode }: { mode: ThemeMode }) {
  const light = mode === "light";
  const dark = mode === "dark";
  return (
    <div
      className="relative flex h-16 w-full items-stretch overflow-hidden rounded-md border border-border"
      aria-hidden="true"
    >
      {(light || mode === "system") && (
        <div className="flex flex-1 flex-col gap-1.5 bg-[#faf9f7] p-2">
          <span className="h-1.5 w-6 rounded-full bg-[#f0632c]" />
          <span className="h-1 w-10 rounded-full bg-[#e7e5e4]" />
          <span className="h-1 w-8 rounded-full bg-[#e7e5e4]" />
          <span className="mt-auto h-2 w-12 rounded-full bg-[#f5f5f4] ring-1 ring-[#e7e5e4]" />
        </div>
      )}
      {(dark || mode === "system") && (
        <div className="flex flex-1 flex-col gap-1.5 bg-[#1c1917] p-2">
          <span className="h-1.5 w-6 rounded-full bg-[#ff7849]" />
          <span className="h-1 w-10 rounded-full bg-[#44403c]" />
          <span className="h-1 w-8 rounded-full bg-[#44403c]" />
          <span className="mt-auto h-2 w-12 rounded-full bg-[#292524] ring-1 ring-[#44403c]" />
        </div>
      )}
      {mode === "system" && (
        <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-border" />
      )}
    </div>
  );
}

function AppearanceSection({ onSave }: { onSave: SavePartial }) {
  const { theme: storedTheme, resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const [savingTheme, setSavingTheme] = useState(false);

  // The active card reflects the live next-themes preference (localStorage);
  // until mounted we highlight nothing to avoid a hydration flash.
  const active: ThemeMode | null = mounted
    ? storedTheme === "light" || storedTheme === "dark" || storedTheme === "system"
      ? storedTheme
      : "dark"
    : null;

  const pick = async (mode: ThemeMode) => {
    if (mode === active) return;
    setTheme(mode); // applies live through next-themes
    setSavingTheme(true);
    const ok = await onSave({ theme: mode }, { silent: true });
    setSavingTheme(false);
    if (ok) {
      toast.success(
        `Theme set to ${mode === "system" ? "System" : mode === "light" ? "Light" : "Dark"}`,
        {
          description:
            mode === "system" && resolvedTheme
              ? `Currently resolving to ${resolvedTheme}.`
              : "Saved to your account settings.",
        }
      );
    }
  };

  return (
    <div className="grid gap-4 sm:gap-6">
      <Card className="rounded-xl">
        <CardHeader>
          <CardTitle className="font-display text-base">Theme</CardTitle>
          <CardDescription>
            Choose the interface theme — it applies instantly and is saved to your account.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div role="radiogroup" aria-label="Theme mode" className="grid gap-3 sm:grid-cols-3">
            {THEME_CARDS.map((card) => {
              const isActive = active === card.value;
              return (
                <button
                  key={card.value}
                  type="button"
                  role="radio"
                  aria-checked={isActive}
                  disabled={savingTheme}
                  onClick={() => void pick(card.value)}
                  className={cn(
                    "group relative flex min-h-11 flex-col gap-2.5 rounded-xl border p-3 text-left transition-all",
                    "hover:border-primary/50 hover:shadow-sm focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                    isActive ? "border-primary/60 bg-primary/5" : "border-border bg-card/60"
                  )}
                >
                  <ThemePreview mode={card.value} />
                  <div className="flex items-center justify-between gap-2">
                    <div className="grid gap-0.5">
                      <span className="text-sm font-semibold">{card.label}</span>
                      <span className="text-[11px] leading-snug text-muted-foreground">
                        {card.hint}
                      </span>
                    </div>
                    {isActive && (
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>
      <LocalUiPrefsSection />
    </div>
  );
}

/** Local-only interface preferences (localStorage, never sent to the server). */
function LocalUiPrefsSection() {
  const { prefs, setPref } = useUiPrefs();

  return (
    <Card className="rounded-xl">
      <CardHeader>
        <CardTitle className="font-display text-base">Interface preferences</CardTitle>
        <CardDescription>
          Presentation tweaks saved in this browser only — they apply instantly and are never
          sent to the server.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <SwitchRow
          id="ui-reduce-motion"
          title="Reduce motion"
          description="Minimize animated transitions throughout the interface."
          checked={prefs.reduceMotion}
          onCheckedChange={(v) => setPref("reduceMotion", v)}
        />
        <SwitchRow
          id="ui-compact-spacing"
          title="Compact spacing"
          description="Tighter padding and denser lists for information-heavy screens."
          checked={prefs.compactSpacing}
          onCheckedChange={(v) => setPref("compactSpacing", v)}
        />
        <SwitchRow
          id="ui-auto-collapse"
          title="Auto-collapse sidebar"
          description="Start with the navigation sidebar collapsed on wide screens."
          checked={prefs.autoCollapseSidebar}
          onCheckedChange={(v) => setPref("autoCollapseSidebar", v)}
        />
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Notifications                                                       */
/* ------------------------------------------------------------------ */

function NotificationsSection({
  value,
  onSave,
}: {
  value: AppSettings["notifications"];
  onSave: SavePartial;
}) {
  const initial = {
    expiryAlerts: value.expiryAlerts,
    verificationResults: value.verificationResults,
    threshold: value.expiryThresholdDays,
  };
  const { draft, setDraft, dirty, busy, setBusy } = useSectionDraft(initial);

  const save = async () => {
    setBusy(true);
    await onSave({
      notifications: {
        expiryAlerts: draft.expiryAlerts,
        expiryThresholdDays: draft.threshold,
        verificationResults: draft.verificationResults,
      },
    });
    setBusy(false);
  };

  return (
    <Card className="rounded-xl">
      <CardHeader>
        <CardTitle className="font-display text-base">Notifications</CardTitle>
        <CardDescription>Choose which events create alerts in your workspace.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        <SwitchRow
          id="notif-expiry"
          title="Expiry alerts"
          description={`Notify me when a warranty is within ${draft.threshold} days of expiring.`}
          checked={draft.expiryAlerts}
          onCheckedChange={(v) => setDraft({ ...draft, expiryAlerts: v })}
        />
        <div className="grid gap-3">
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="notif-threshold">Alert threshold</Label>
            <span className="rounded-md border border-border bg-muted/50 px-2 py-0.5 text-xs font-semibold tabular-nums">
              {draft.threshold} {draft.threshold === 1 ? "day" : "days"}
            </span>
          </div>
          <Slider
            id="notif-threshold"
            min={1}
            max={90}
            step={1}
            value={[draft.threshold]}
            onValueChange={(vals) => setDraft({ ...draft, threshold: vals[0] ?? draft.threshold })}
            aria-label="Expiry alert threshold in days"
          />
          <div className="flex justify-between text-[11px] text-muted-foreground">
            <span>1 day</span>
            <span>90 days</span>
          </div>
        </div>
        <SwitchRow
          id="notif-results"
          title="Verification results"
          description="Notify me when a verification completes."
          checked={draft.verificationResults}
          onCheckedChange={(v) => setDraft({ ...draft, verificationResults: v })}
        />
      </CardContent>
      <CardFooter className="justify-end border-t border-border">
        <SaveButton disabled={!dirty || busy} busy={busy} onClick={save} />
      </CardFooter>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* AI Assistant                                                        */
/* ------------------------------------------------------------------ */

function AiSection({ value, onSave }: { value: AppSettings["ai"]; onSave: SavePartial }) {
  const { draft, setDraft, dirty, busy, setBusy } = useSectionDraft(value);
  const consentMissing = draft.enableAiAssist && !draft.consentGiven;

  const save = async () => {
    if (consentMissing) return;
    setBusy(true);
    await onSave({ ai: { enableAiAssist: draft.enableAiAssist, consentGiven: draft.consentGiven } });
    setBusy(false);
  };

  return (
    <Card className="rounded-xl border-ai/30">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-display text-base">
          <Sparkles className="h-4 w-4 text-ai" aria-hidden="true" />
          AI Assistant
        </CardTitle>
        <CardDescription>
          AI-assisted extraction is optional and disabled by default.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <SwitchRow
          id="ai-enable"
          title="Enable AI-assisted extraction (external service)"
          description="Local OCR always runs first; the external service is contacted only while this is on."
          checked={draft.enableAiAssist}
          onCheckedChange={(v) => setDraft({ ...draft, enableAiAssist: v })}
        />
        <div className="grid gap-2">
          <div className="flex items-start gap-2">
            <Checkbox
              id="ai-consent"
              checked={draft.consentGiven}
              onCheckedChange={(v) => setDraft({ ...draft, consentGiven: v === true })}
              className="mt-0.5"
            />
            <label htmlFor="ai-consent" className="text-sm leading-relaxed">
              I understand invoice images may be sent to the configured external AI
              service for extraction. Local OCR runs first; this is optional.
            </label>
          </div>
          {consentMissing && (
            <p role="alert" className="text-xs text-destructive">
              Consent is required before AI-assisted extraction can be enabled.
            </p>
          )}
        </div>
      </CardContent>
      <CardFooter className="justify-end border-t border-border">
        <SaveButton disabled={!dirty || busy || consentMissing} busy={busy} onClick={save} />
      </CardFooter>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Warranty defaults                                                   */
/* ------------------------------------------------------------------ */

function WarrantyDefaultsSection({
  value,
  onSave,
}: {
  value: AppSettings["warrantyDefaults"];
  onSave: SavePartial;
}) {
  const initial = { months: value.months, type: value.type as string };
  const { draft, setDraft, dirty, busy, setBusy } = useSectionDraft(initial);

  const save = async () => {
    setBusy(true);
    await onSave({
      warrantyDefaults: {
        months: draft.months,
        type: draft.type === "extended" ? "extended" : "standard",
      },
    });
    setBusy(false);
  };

  return (
    <Card className="rounded-xl">
      <CardHeader>
        <CardTitle className="font-display text-base">Warranty defaults</CardTitle>
        <CardDescription>
          Pre-filled values used when registering products and running verifications.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5 sm:grid-cols-2">
        <div className="grid content-start gap-3">
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="default-months">Default warranty length</Label>
            <span className="rounded-md border border-border bg-muted/50 px-2 py-0.5 text-xs font-semibold tabular-nums">
              {draft.months} {draft.months === 1 ? "month" : "months"}
            </span>
          </div>
          <Slider
            id="default-months"
            min={1}
            max={120}
            step={1}
            value={[draft.months]}
            onValueChange={(vals) => setDraft({ ...draft, months: vals[0] ?? draft.months })}
            aria-label="Default warranty length in months"
          />
          <p className="flex justify-between text-[11px] text-muted-foreground" aria-hidden="true">
            <span>1 month</span>
            <span>120 months</span>
          </p>
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="default-warranty-type">Default warranty type</Label>
          <Select
            value={draft.type}
            onValueChange={(v) => setDraft({ ...draft, type: v })}
          >
            <SelectTrigger id="default-warranty-type" className="h-10 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="standard">Standard</SelectItem>
              <SelectItem value="extended">Extended</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Pre-filled whenever you register a product or run a verification.
          </p>
        </div>
      </CardContent>
      <CardFooter className="justify-end border-t border-border">
        <SaveButton disabled={!dirty || busy} busy={busy} onClick={save} />
      </CardFooter>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Shell                                                               */
/* ------------------------------------------------------------------ */

function SettingsSkeleton() {
  return (
    <div className="grid gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <Card key={i} className="rounded-xl">
          <CardHeader>
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-64" />
          </CardHeader>
          <CardContent className="grid gap-3">
            <Skeleton className="h-10 w-full sm:max-w-sm" />
            <Skeleton className="h-10 w-full sm:max-w-sm" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

const SETTINGS_TABS = [
  { value: "overview", label: "Account", icon: CircleUser },
  { value: "profile", label: "Profile", icon: UserRound },
  { value: "appearance", label: "Appearance", icon: Palette },
  { value: "notifications", label: "Notifications", icon: Bell },
  { value: "ai", label: "AI Assistant", icon: Sparkles },
  { value: "warranty", label: "Warranty", icon: BadgeCheck },
  { value: "security", label: "Security", icon: Lock },
  { value: "data", label: "Data & Storage", icon: Database },
  { value: "danger", label: "Danger Zone", icon: TriangleAlert },
  { value: "shortcuts", label: "Help & About", icon: Keyboard },
] as const satisfies ReadonlyArray<{ value: string; label: string; icon: LucideIcon }>;

type SettingsTab = (typeof SETTINGS_TABS)[number]["value"];

const TAB_SUMMARY: Record<SettingsTab, string> = {
  overview: "Your account, live workspace stats and privacy model.",
  profile: "Display name and sign-in identity.",
  appearance: "Theme, motion and density preferences.",
  notifications: "Expiry alerts and verification results.",
  ai: "Optional AI-assisted extraction with explicit consent.",
  warranty: "Default warranty length and type.",
  security: "Password, devices and security activity.",
  data: "Storage totals, demo data, export and reset.",
  danger: "Permanent, irreversible account deletion.",
  shortcuts: "Keyboard shortcuts and application information.",
};

export function SettingsView() {
  const { data, loading, error, refresh } = useApi<AppSettings>("/api/settings");
  const { user } = useAuth();
  // Local UI prefs (compact spacing changes the AppShell <main> padding — the
  // mobile pill rail's negative margins must mirror it to stay aligned).
  const { prefs } = useUiPrefs();
  // Track the last-fetched snapshot separately from the editable current value
  // so that (a) refetches adopt server state and (b) local saves are not clobbered.
  const [pair, setPair] = useState<{ data: AppSettings | null; current: AppSettings | null }>(
    () => ({ data, current: data })
  );
  if (pair.data !== data) {
    setPair({ data, current: data });
  }
  const current = pair.current;

  // Adopt the ?tab= hash param (render-phase adjustment — no effects) so the
  // topbar "Security & activity" shortcut can deep-link into a section.
  const { params: routeParams } = useHashRoute();
  const routeTab = typeof routeParams.tab === "string" ? routeParams.tab : "";
  const [tabPair, setTabPair] = useState<{ routeTab: string; tab: SettingsTab }>(() => ({
    routeTab,
    tab: SETTINGS_TABS.some((t) => t.value === routeTab) ? (routeTab as SettingsTab) : "overview",
  }));
  if (tabPair.routeTab !== routeTab) {
    setTabPair({
      routeTab,
      tab: SETTINGS_TABS.some((t) => t.value === routeTab) ? (routeTab as SettingsTab) : tabPair.tab,
    });
  }
  const tab = tabPair.tab;
  const setTab = (next: string) => setTabPair({ routeTab: tabPair.routeTab, tab: next as SettingsTab });

  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

  const handleSave: SavePartial = async (partial, opts) => {
    if (!current) return false;
    try {
      // Partial patch — the server deep-merges sections and returns the full settings.
      const saved = await apiPut<AppSettings>("/api/settings", partial);
      setPair({ data: pair.data, current: saved });
      if (!opts?.silent) toast.success("Settings saved");
      return true;
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    }
  };

  if (loading && !data) return <SettingsSkeleton />;

  if (error && !data) {
    return (
      <EmptyState
        icon={SettingsIcon}
        title="Could not load settings"
        description={error}
        action={
          <Button onClick={refresh}>
            <RefreshCw /> Retry
          </Button>
        }
      />
    );
  }

  if (!current) return <SettingsSkeleton />;

  const tabContent: Record<SettingsTab, ReactNode> = {
    overview: <OverviewSection profileName={current.profile.name} />,
    profile: <ProfileSection value={current.profile} onSave={handleSave} />,
    appearance: <AppearanceSection onSave={handleSave} />,
    notifications: <NotificationsSection value={current.notifications} onSave={handleSave} />,
    ai: <AiSection value={current.ai} onSave={handleSave} />,
    warranty: <WarrantyDefaultsSection value={current.warrantyDefaults} onSave={handleSave} />,
    security: <SecuritySection />,
    data: <DataSection />,
    danger: (
      <div className="grid gap-4 sm:gap-6">
        <p className="flex items-start gap-2 rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          Tip: export your data from the Data &amp; Storage tab first — after the account is
          deleted, nothing can be recovered.
        </p>
        <DangerZone />
      </div>
    ),
    shortcuts: <ShortcutsAboutSection />,
  };

  const displayName = current.profile.name || user?.name || "";
  const railBleed = prefs.compactSpacing
    ? "-mx-3 px-3 md:-mx-5 md:px-5"
    : "-mx-4 px-4 md:-mx-6 md:px-6";

  return (
    <motion.div
      initial="hidden"
      animate="show"
      variants={{ hidden: {}, show: { transition: { staggerChildren: 0.03 } } }}
      className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-4 pb-20 sm:gap-6 lg:pb-6"
    >
      {/* Page header — full width above the nav/content grid (never inside a column) */}
      <motion.header
        variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
        className="flex items-center justify-between gap-3 border-b border-border/70 pb-4 sm:pb-5"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-sm font-bold text-primary"
            aria-hidden="true"
          >
            {initialsOf(displayName)}
          </span>
          <div className="min-w-0">
            <h2 className="truncate font-display text-lg font-semibold">Account settings</h2>
            <p className="truncate text-sm text-muted-foreground">
              Account control center — {TAB_SUMMARY[tab]}
            </p>
          </div>
        </div>
        <Button
          variant="outline"
          size="icon"
          className="size-10 shrink-0"
          onClick={refresh}
          aria-label="Reload settings"
        >
          <RefreshCw />
        </Button>
      </motion.header>

      <motion.div variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } }}>
        <Tabs value={tab} onValueChange={(value) => setTab(value as SettingsTab)}>
          {/* Nav + content — block flow on mobile (sticky rail under the topbar),
              2-col grid on lg+. The sticky lives on the nav CELL itself so the
              containing block is the tall content wrapper at every breakpoint
              (a sticky inside a short cell can never travel). */}
          <div className="lg:grid lg:grid-cols-[212px_minmax(0,1fr)] lg:gap-6">
            <div className="sticky top-16 z-20 min-w-0 lg:top-24 lg:self-start">
              <div
                className={cn(
                  "mb-4 border-b border-border/60 bg-background/90 py-2 backdrop-blur-md lg:mx-0 lg:mb-0 lg:border-0 lg:bg-transparent lg:px-0 lg:py-0 lg:backdrop-blur-none",
                  railBleed
                )}
              >
                <TabsList
                  aria-label="Settings sections"
                  className="h-auto w-full max-w-full flex-row justify-start gap-1 overflow-x-auto rounded-xl p-1 scrollbar-thin lg:flex-col lg:items-stretch lg:max-h-[calc(100vh-8rem)] lg:overflow-y-auto"
                >
                  {SETTINGS_TABS.map((tabItem) => (
                    <TabsTrigger
                      key={tabItem.value}
                      value={tabItem.value}
                      id={`settings-tab-${tabItem.value}`}
                      className="min-h-10 flex-none gap-2 px-3 lg:w-full lg:justify-start"
                    >
                      <tabItem.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="whitespace-nowrap">{tabItem.label}</span>
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={tab}
                role="tabpanel"
                aria-labelledby={`settings-tab-${tab}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
                className="min-w-0"
              >
                {tabContent[tab]}
              </motion.div>
            </AnimatePresence>
          </div>
        </Tabs>
      </motion.div>
    </motion.div>
  );
}
