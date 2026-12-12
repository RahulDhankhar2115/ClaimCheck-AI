"use client";

// ClaimCheck AI — application root (performance-optimized).
//  1. <AuthProvider> resolves the session (GET /api/auth/session).
//  2. Splash while resolving → animated LoginView for guests → the app.
//  3. Authenticated users landing on the marketing hash are routed to the dashboard.
//
//  Bundle strategy: the critical path ships only the auth gate + login view.
//  Every authenticated view, the app shell and the AI widget are separate
//  chunks loaded on demand (with skeleton fallbacks), and the priority
//  chunks are warmed during browser idle time so navigation stays instant
//  without bloating the initial load.

import { useEffect } from "react";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import dynamic from "next/dynamic";
import { AuthProvider, useAuth } from "@/hooks/use-auth";
import { useHashRoute, navigateTo } from "@/lib/hash-router";
import { useUiPrefs } from "@/hooks/use-ui-prefs";
import { AuthSplash, LoginView } from "@/components/views/login";
import { ViewSkeleton } from "@/components/shared/view-skeleton";
/* ------------------------------------------------------------------ */
/* Lazy application chunks                                              */
/* ------------------------------------------------------------------ */

const LandingView = dynamic(
  () => import("@/components/views/landing").then((m) => m.LandingView),
  { ssr: false, loading: () => <ViewSkeleton /> }
);

const AppShell = dynamic(
  () => import("@/components/app-shell/app-shell").then((m) => m.AppShell),
  { ssr: false }
);

const DashboardView = dynamic(
  () => import("@/components/views/dashboard").then((m) => m.DashboardView),
  { ssr: false, loading: () => <ViewSkeleton /> }
);

const VerificationView = dynamic(
  () => import("@/components/views/verification").then((m) => m.VerificationView),
  { ssr: false, loading: () => <ViewSkeleton /> }
);

const HistoryView = dynamic(
  () => import("@/components/views/history").then((m) => m.HistoryView),
  { ssr: false, loading: () => <ViewSkeleton /> }
);

const RegistryView = dynamic(
  () => import("@/components/views/registry").then((m) => m.RegistryView),
  { ssr: false, loading: () => <ViewSkeleton /> }
);

const PlatformsView = dynamic(
  () => import("@/components/views/platforms").then((m) => m.PlatformsView),
  { ssr: false, loading: () => <ViewSkeleton /> }
);

const WarrantyManagementView = dynamic(
  () => import("@/components/views/warranties").then((m) => m.WarrantyManagementView),
  { ssr: false, loading: () => <ViewSkeleton /> }
);

const AnalyticsView = dynamic(
  () => import("@/components/views/analytics").then((m) => m.AnalyticsView),
  { ssr: false, loading: () => <ViewSkeleton /> }
);

const SettingsView = dynamic(
  () => import("@/components/views/settings").then((m) => m.SettingsView),
  { ssr: false, loading: () => <ViewSkeleton /> }
);

const AiChatWidget = dynamic(
  () => import("@/components/ai-assistant/ai-chat-widget").then((m) => m.AiChatWidget),
  { ssr: false }
);

/* ------------------------------------------------------------------ */
/* Idle-time chunk warmup                                               */
/* ------------------------------------------------------------------ */

/**
 * Warms the lazy chunks in priority tiers while the browser is idle, so the
 * login → dashboard transition and the first view switches resolve instantly.
 * Staggered to never compete with the initial critical path.
 */
function useIdleChunkWarmup() {
  useEffect(() => {
    const idle = (cb: () => void, timeout: number) => {
      if (typeof window === "undefined") return;
      if ("requestIdleCallback" in window) {
        (window as Window).requestIdleCallback(cb, { timeout });
      } else {
        setTimeout(cb, timeout);
      }
    };

    // Tier 0 — guest first screen (landing) + login→app transition pieces.
    idle(() => {
      void import("@/components/views/landing");
      void import("@/components/app-shell/app-shell");
      void import("@/components/views/dashboard");
    }, 300);

    // Tier 2 — the primary user action (new verification) + history.
    idle(() => {
      void import("@/components/views/verification");
      void import("@/components/views/history");
    }, 3000);

    // Tier 3 — remaining views + AI widget.
    idle(() => {
      void import("@/components/views/settings");
      void import("@/components/views/analytics");
    }, 4500);
    idle(() => {
      void import("@/components/views/registry");
      void import("@/components/views/platforms");
      void import("@/components/views/warranties");
      void import("@/components/ai-assistant/ai-chat-widget");
    }, 6000);
  }, []);
}

/* ------------------------------------------------------------------ */
/* Root                                                                 */
/* ------------------------------------------------------------------ */

export default function Page() {
  const { prefs } = useUiPrefs();

  // "Reduce motion" preference disables transform/layout animations globally.
  return (
    <MotionConfig reducedMotion={prefs.reduceMotion ? "always" : "user"}>
      <AuthProvider>
        <AuthGate />
      </AuthProvider>
    </MotionConfig>
  );
}

function AuthGate() {
  const { status } = useAuth();
  const { view } = useHashRoute();
  // Warm app chunks during idle regardless of auth state — guests become
  // authenticated users the moment they sign in.
  useIdleChunkWarmup();

  // Guests: the home hash shows the marketing landing page; any app hash
  // (verify, overview, …) funnels into the sign-in view first.
  const guestScreen = view === "landing" ? "landing" : "login";

  return (
    <AnimatePresence mode="wait" initial={false}>
      {status === "loading" && (
        <motion.div key="splash" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
          <AuthSplash />
        </motion.div>
      )}
      {status === "guest" && guestScreen === "landing" && (
        <motion.div key="landing" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.3, ease: "easeOut" }}>
          <LandingView />
        </motion.div>
      )}
      {status === "guest" && guestScreen === "login" && (
        <motion.div key="login" initial={{ opacity: 0, scale: 0.995 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.995 }} transition={{ duration: 0.3, ease: "easeOut" }}>
          <LoginView />
        </motion.div>
      )}
      {status === "authenticated" && (
        <motion.div key="app" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.3, ease: "easeOut" }}>
          <AuthenticatedApp />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function AuthenticatedApp() {
  const { view } = useHashRoute();
  const { status } = useAuth();

  // After sign-in, skip the marketing landing and jump straight into the app.
  useEffect(() => {
    if (status === "authenticated" && view === "landing") navigateTo("overview");
  }, [status, view]);

  return (
    <>
      <AppShell>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={view}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
          >
            {view === "landing" && <DashboardView />}
            {view === "overview" && <DashboardView />}
            {view === "verify" && <VerificationView />}
            {view === "history" && <HistoryView />}
            {view === "platforms" && <PlatformsView />}
            {view === "registry" && <RegistryView />}
            {view === "warranties" && <WarrantyManagementView />}
            {view === "analytics" && <AnalyticsView />}
            {view === "settings" && <SettingsView />}
          </motion.div>
        </AnimatePresence>
      </AppShell>
      <AiChatWidget />
    </>
  );
}
