"use client";

import { motion } from "framer-motion";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { navigateTo } from "@/lib/hash-router";
import { useHashRoute } from "@/lib/hash-router";
import { NAV_ITEMS } from "./nav-items";

export function NavList({
  collapsed,
  onNavigate,
  className,
}: {
  collapsed: boolean;
  onNavigate: () => void;
  className?: string;
}) {
  const { view: activeView } = useHashRoute();

  return (
    <TooltipProvider delayDuration={collapsed ? 0 : 400}>
      <nav className={cn("flex flex-col gap-1", className)} aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const active = activeView === item.view;
          const button = (
            <button
              key={item.view}
              onClick={() => {
                navigateTo(item.view);
                onNavigate();
              }}
              className={cn(
                "group relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors min-h-[44px]",
                active
                  ? "bg-sidebar-accent text-foreground"
                  : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
                collapsed && "justify-center px-0"
              )}
              aria-current={active ? "page" : undefined}
            >
              {active && (
                <motion.span
                  layoutId="nav-active-indicator"
                  className="absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-primary"
                  transition={{ type: "spring", stiffness: 350, damping: 30 }}
                />
              )}
              <item.icon className={cn("h-4.5 w-4.5 shrink-0", active && "text-primary")} />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );

          if (collapsed) {
            return (
              <Tooltip key={item.view}>
                <TooltipTrigger asChild>{button}</TooltipTrigger>
                <TooltipContent side="right" sideOffset={8} className="font-medium">
                  {item.label}
                </TooltipContent>
              </Tooltip>
            );
          }
          return button;
        })}
      </nav>
    </TooltipProvider>
  );
}
