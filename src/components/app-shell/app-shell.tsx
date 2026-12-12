"use client";

import { useEffect, useState } from "react";
import { useRouterNav } from "./nav-items";
import { NavList } from "./nav-list";
import { Topbar } from "./topbar";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { LogoFull } from "@/components/brand/logo";
import { PanelLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useUiPrefs } from "@/hooks/use-ui-prefs";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { prefs } = useUiPrefs();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const nav = useRouterNav();

  // Persisted collapse preference is read after mount to avoid SSR hydration mismatch.
  // The Settings "Auto-collapse sidebar" pref takes precedence when enabled.
  useEffect(() => {
    const autoCollapse = localStorage.getItem("claimcheck:ui-prefs");
    if (autoCollapse && autoCollapse.includes('"autoCollapseSidebar":true')) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCollapsed(true);
      return;
    }
    const stored = localStorage.getItem("cc-sidebar-collapsed");
    if (stored === "1") setCollapsed(true);
  }, []);

  const toggleCollapse = () => {
    setCollapsed((c) => {
      localStorage.setItem("cc-sidebar-collapsed", c ? "0" : "1");
      return !c;
    });
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 hidden lg:flex flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-300 ease-in-out",
          collapsed ? "w-[76px]" : "w-64"
        )}
      >
        <div className={cn("flex h-16 items-center border-b border-sidebar-border", collapsed ? "justify-center px-2" : "px-5")}>
          <button
            onClick={() => nav("landing")}
            className="rounded-lg focus-visible:outline-2 focus-visible:outline-ring transition-transform hover:scale-[1.03] active:scale-[0.98]"
            aria-label="ClaimCheck AI home"
          >
            <LogoFull size={collapsed ? 30 : 32} compact={collapsed} />
          </button>
        </div>
        <NavList collapsed={collapsed} onNavigate={() => {}} />
        <div className="mt-auto border-t border-sidebar-border p-3">
          <button
            onClick={toggleCollapse}
            className={cn(
              "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground",
              collapsed && "justify-center"
            )}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <PanelLeft className="h-4.5 w-4.5 shrink-0" />
            {!collapsed && <span>Collapse</span>}
          </button>
        </div>
      </aside>

      <div className={cn("flex min-h-screen flex-col transition-[padding] duration-300 ease-in-out", collapsed ? "lg:pl-[76px]" : "lg:pl-64")}>
        <Topbar onMenuClick={() => setMobileOpen(true)} />
        <main className={cn("mx-auto w-full max-w-[1440px] flex-1", prefs.compactSpacing ? "px-3 py-4 md:px-5 lg:px-6" : "px-4 py-6 md:px-6 lg:px-8")}>
          {children}
        </main>
      </div>

      {/* Mobile navigation */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72 bg-sidebar p-0">
          <SheetHeader className="border-b border-sidebar-border px-5 py-4">
            <SheetTitle className="flex items-center">
              <LogoFull size={30} />
            </SheetTitle>
          </SheetHeader>
          <NavList collapsed={false} onNavigate={() => setMobileOpen(false)} className="px-3 py-4" />
        </SheetContent>
      </Sheet>
    </div>
  );
}

