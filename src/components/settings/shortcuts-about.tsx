"use client";

// ClaimCheck AI — Settings → Shortcuts + About.
// Content preserved from the original Settings view: keyboard shortcut
// reference, command palette cheatsheet, and application information.

import {
  Command as CommandIcon,
  Info,
  Keyboard,
} from "lucide-react";

import { openCommandPalette, useIsMac } from "@/components/app-shell/command-palette";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

function ShortcutsSection() {
  const isMac = useIsMac();
  const rows: { keys: string; label: string; hint: string }[] = [
    {
      keys: isMac ? "Cmd K" : "Ctrl K",
      label: "Command palette",
      hint: "Navigate, run actions and search from anywhere.",
    },
    {
      keys: "?",
      label: "Shortcuts help",
      hint: "Open this keyboard reference from any page.",
    },
    {
      keys: "Esc",
      label: "Close dialogs",
      hint: "Dismiss the palette, help and confirmation dialogs.",
    },
  ];
  const paletteRows: { keys: string; label: string }[] = [
    { keys: "Up Down", label: "Move through palette results" },
    { keys: "Enter", label: "Run the highlighted command" },
    { keys: "Esc", label: "Close the palette" },
  ];

  return (
    <Card className="rounded-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-display text-base">
          <Keyboard className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          Keyboard shortcuts
        </CardTitle>
        <CardDescription>Move through ClaimCheck AI at keyboard speed.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        <div className="grid gap-1">
          {rows.map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between gap-4 rounded-lg px-3 py-2.5 transition-colors hover:bg-accent/50"
            >
              <div className="grid gap-0.5">
                <p className="text-sm font-medium">{row.label}</p>
                <p className="text-xs text-muted-foreground">{row.hint}</p>
              </div>
              <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                {row.keys}
              </kbd>
            </div>
          ))}
        </div>
        <div className="grid gap-2 rounded-lg border border-border p-4">
          <p className="text-sm font-medium">Inside the command palette</p>
          <div className="grid gap-1">
            {paletteRows.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-4 rounded-lg px-3 py-1.5 transition-colors hover:bg-accent/50"
              >
                <span className="text-sm text-muted-foreground">{row.label}</span>
                <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                  {row.keys}
                </kbd>
              </div>
            ))}
          </div>
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground">
          The command palette is one keystroke for everything: jump to any of the eight app
          views, toggle the theme, seed demo data, export every record as JSON, and
          live-search your registered products and past verifications as you type.
        </p>
      </CardContent>
    </Card>
  );
}

const TECH_STACK = [
  "Next.js 16",
  "TypeScript",
  "Tailwind CSS",
  "Tesseract.js",
  "Prisma + SQLite",
  "Recharts",
  "Framer Motion",
] as const;

function AboutSection() {
  return (
    <Card className="rounded-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-display text-base">
          <Info className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          About ClaimCheck AI
        </CardTitle>
        <CardDescription>What this application is and how it was built.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        <div className="grid gap-1">
          <p className="font-display text-base font-semibold">ClaimCheck AI v2.0 — Academic Edition</p>
          <p className="text-sm text-muted-foreground">
            Built by Rahul · B.Tech CSE (AI &amp; ML) · Geeta University, Panipat
          </p>
        </div>
        <div className="grid gap-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Tech stack
          </p>
          <ul className="flex flex-wrap gap-1.5" aria-label="Technology stack">
            {TECH_STACK.map((tech) => (
              <li
                key={tech}
                className="rounded-full border border-border bg-muted/50 px-2.5 py-1 text-xs font-medium text-muted-foreground"
              >
                {tech}
              </li>
            ))}
          </ul>
        </div>
      </CardContent>
      <CardFooter className="justify-end border-t border-border">
        <Button
          variant="outline"
          size="sm"
          className="h-9"
          onClick={openCommandPalette}
          aria-label="Open the command palette"
        >
          <CommandIcon aria-hidden="true" />
          Open command palette
        </Button>
      </CardFooter>
    </Card>
  );
}

export function ShortcutsAboutSection() {
  return (
    <div className="grid gap-4 sm:gap-6">
      <ShortcutsSection />
      <AboutSection />
    </div>
  );
}
