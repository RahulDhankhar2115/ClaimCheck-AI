"use client";

import {
  LayoutDashboard,
  ShieldCheck,
  ClipboardList,
  Package,
  Shield,
  ChartNoAxesColumn,
  Settings,
  Store,
  type LucideIcon,
} from "lucide-react";
import { navigateTo, type AppView } from "@/lib/hash-router";

export interface NavItem {
  view: AppView;
  label: string;
  icon: LucideIcon;
  description: string;
}

export const NAV_ITEMS: NavItem[] = [
  { view: "overview", label: "Overview", icon: LayoutDashboard, description: "Operational dashboard" },
  { view: "verify", label: "New Verification", icon: ShieldCheck, description: "Run a claim verification" },
  { view: "history", label: "Verification History", icon: ClipboardList, description: "Past verification records" },
  { view: "platforms", label: "Supported Platforms", icon: Store, description: "Amazon, Flipkart, Zepto, Blinkit & more" },
  { view: "registry", label: "Product Registry", icon: Package, description: "Registered products" },
  { view: "warranties", label: "Warranty Management", icon: Shield, description: "Active & expiring warranties" },
  { view: "analytics", label: "Analytics & Reports", icon: ChartNoAxesColumn, description: "Trends and insights" },
  { view: "settings", label: "Settings", icon: Settings, description: "Preferences and rules" },
];

export const VIEW_TITLES: Record<string, { title: string; sub: string }> = {
  overview: { title: "Overview", sub: "Verification activity at a glance" },
  verify: { title: "New Verification", sub: "Analyze an invoice and verify a warranty claim" },
  history: { title: "Verification History", sub: "All previous verification records" },
  platforms: { title: "Supported Platforms", sub: "Invoice intelligence for every major e-commerce platform" },
  registry: { title: "Product Registry", sub: "Manage registered products and warranty rules" },
  warranties: { title: "Warranty Management", sub: "Track active and expiring warranties" },
  analytics: { title: "Analytics & Reports", sub: "Insights from your verification data" },
  settings: { title: "Settings", sub: "Preferences, rules and data management" },
};

export function useRouterNav() {
  return (view: AppView) => navigateTo(view);
}
