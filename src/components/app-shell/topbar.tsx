"use client";

import { useCallback, useEffect, useState } from "react";
import { Menu, Search, Bell, CheckCheck, Settings as SettingsIcon, ChevronRight, UserCircle, LogOut as LogOutIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { LogoMark } from "@/components/brand/logo";
import { VIEW_TITLES } from "./nav-items";
import { ThemeToggle } from "./theme-toggle";
import { GlobalCommandLayer, openCommandPalette, useIsMac } from "./command-palette";
import { useHashRoute, navigateTo } from "@/lib/hash-router";
import { useAuth } from "@/hooks/use-auth";
import { apiGet, apiPatch } from "@/lib/api-client";
import { toast } from "sonner";
import { format } from "date-fns";
import type { NotificationDTO } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";

export function Topbar({ onMenuClick }: { onMenuClick: () => void }) {
  const { view } = useHashRoute();
  const meta = VIEW_TITLES[view] ?? { title: "ClaimCheck AI", sub: "" };

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-3 px-4 md:px-6 lg:px-8">
          <Button variant="ghost" size="icon" className="lg:hidden h-10 w-10" onClick={onMenuClick} aria-label="Open navigation menu">
            <Menu className="h-5 w-5" />
          </Button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <LogoMark size={13} className="opacity-70" />
              <span className="hidden sm:inline font-display font-semibold text-foreground/70">ClaimCheck AI</span>
              <ChevronRight className="hidden h-3 w-3 sm:block" />
              <span className="truncate">{meta.title}</span>
            </div>
            <h1 className="font-display text-lg font-bold tracking-tight truncate">{meta.title}</h1>
          </div>

          <PaletteTrigger />
          <NotificationsMenu />
          <ThemeToggle />
          <ProfileMenu />
        </div>
      </header>
      {/* Palette (Ctrl/Cmd+K) + shortcuts help (?) — mounted once for every app view. */}
      <GlobalCommandLayer />
    </>
  );
}

/** Opens the global command palette through a custom DOM event (no prop drilling). */
function PaletteTrigger() {
  const isMac = useIsMac();
  return (
    <Button
      variant="outline"
      onClick={openCommandPalette}
      aria-label="Search or jump to"
      className="h-10 w-10 rounded-lg p-0 text-muted-foreground sm:w-44 sm:justify-start sm:px-3 lg:w-64"
    >
      <Search className="h-4.5 w-4.5 shrink-0" />
      <span className="hidden truncate sm:inline-flex">Search or jump to…</span>
      <kbd className="pointer-events-none ml-auto hidden select-none items-center rounded-md border border-border bg-muted/60 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground lg:flex">
        {isMac ? "⌘ K" : "Ctrl K"}
      </kbd>
    </Button>
  );
}

function NotificationsMenu() {
  const [items, setItems] = useState<NotificationDTO[] | null>(null);
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    try {
      const data = await apiGet<NotificationDTO[] | { items?: NotificationDTO[] }>("/api/notifications");
      const list = Array.isArray(data) ? data : (data.items ?? []);
      setItems(list);
      setUnread(list.filter((n) => !n.read).length);
    } catch {
      setItems([]);
    }
  }, []);

  // Fetch-on-mount + polling for notifications (state updates happen async only).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [load]);

  const markAllRead = async () => {
    try {
      await apiPatch("/api/notifications", { all: true });
      setUnread(0);
      setItems((prev) => prev?.map((n) => ({ ...n, read: true })) ?? null);
    } catch {
      toast.error("Could not mark notifications as read");
    }
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative h-10 w-10" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}>
          <Bell className="h-4.5 w-4.5" />
          {unread > 0 && (
            <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-bold text-destructive-foreground">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 p-0 rounded-xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="font-display text-sm font-semibold">Notifications</div>
          <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={markAllRead} disabled={unread === 0}>
            <CheckCheck className="mr-1.5 h-3.5 w-3.5" /> Mark all read
          </Button>
        </div>
        <div className="max-h-80 overflow-y-auto scrollbar-thin p-2">
          {!items && <div className="space-y-2 p-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full" />)}</div>}
          {items && items.length === 0 && (
            <div className="px-3 py-10 text-center text-sm text-muted-foreground">No notifications yet</div>
          )}
          {items?.map((n) => (
            <div
              key={n.id}
              className={cn(
                "flex gap-3 rounded-lg px-3 py-2.5 transition-colors",
                n.read ? "opacity-70" : "bg-accent/60"
              )}
            >
              <span
                className={cn(
                  "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                  n.type === "warning" ? "bg-warning" : n.type === "success" ? "bg-success" : n.type === "error" ? "bg-destructive" : "bg-primary"
                )}
              />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium leading-snug">{n.title}</div>
                <div className="mt-0.5 text-xs text-muted-foreground leading-relaxed line-clamp-2">{n.message}</div>
                <div className="mt-1 text-[10px] text-muted-foreground">{format(new Date(n.createdAt), "d MMM yyyy, HH:mm")}</div>
              </div>
              {!n.read && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="unread" />}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ProfileMenu() {
  const { user, logout } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  const initials = (user?.name || "U")
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const handleSignOut = async () => {
    setSigningOut(true);
    await logout();
    setSigningOut(false);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-10 gap-2.5 pl-1.5 pr-2" aria-label="User profile menu">
          <Avatar className="h-7 w-7 border border-border">
            <AvatarFallback className="bg-primary/15 text-[11px] font-bold text-primary">{initials}</AvatarFallback>
          </Avatar>
          <span className="hidden font-display text-sm font-semibold sm:inline">{user?.name || "User"}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 rounded-xl">
        <DropdownMenuLabel className="font-normal">
          <div className="text-sm font-semibold">{user?.name || "ClaimCheck User"}</div>
          <div className="text-xs text-muted-foreground">{user?.email || "—"}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => navigateTo("settings")} className="cursor-pointer">
          <SettingsIcon className="mr-2 h-4 w-4" /> Settings
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigateTo("settings", { tab: "security" })} className="cursor-pointer">
          <UserCircle className="mr-2 h-4 w-4" /> Security &amp; activity
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={handleSignOut}
          disabled={signingOut}
          className="cursor-pointer text-destructive focus:text-destructive"
        >
          {signingOut ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LogOutIcon className="mr-2 h-4 w-4" />}
          {signingOut ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
