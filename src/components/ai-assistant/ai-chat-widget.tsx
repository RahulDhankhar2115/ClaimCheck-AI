"use client";

// ClaimCheck AI — floating AI assistant (bottom-right).
// Popup chat powered by /api/chat (z-ai-web-dev-sdk, backend only).
// Context-aware: any view can dispatch a `claimcheck:ask-ai` custom event
// with { question } to open the assistant with a prefilled question.

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import ReactMarkdown, { type Components } from "react-markdown";
import {
  AlertTriangle,
  Bot,
  Loader2,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { apiPost } from "@/lib/api-client";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  ts: number;
}

const STORAGE_KEY = "cc-assistant-v1";
const MAX_STORED = 40;
const MAX_HISTORY_SENT = 16;
export const ASK_AI_EVENT = "claimcheck:ask-ai";

const SUGGESTIONS: { icon: typeof Sparkles; label: string; question: string }[] = [
  {
    icon: TrendingUp,
    label: "Summarise my verifications",
    question: "Summarise the verification activity on my dashboard right now.",
  },
  {
    icon: ShieldCheck,
    label: "How does verification work?",
    question: "How does ClaimCheck AI verify an invoice, step by step?",
  },
  {
    icon: AlertTriangle,
    label: "What does FLAGGED mean?",
    question: "What does a FLAGGED verification result mean, and what should I do next?",
  },
  {
    icon: Sparkles,
    label: "Check my warranties",
    question: "Which of my warranties are active or expiring soon?",
  },
];

const mdComponents: Components = {
  p: ({ children }) => <p className="whitespace-pre-wrap leading-relaxed">{children}</p>,
  ul: ({ children }) => <ul className="my-1.5 list-disc space-y-1 pl-4">{children}</ul>,
  ol: ({ children }) => <ol className="my-1.5 list-decimal space-y-1 pl-4">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer" className="font-medium text-primary underline underline-offset-2">
      {children}
    </a>
  ),
  code: ({ children }) => (
    <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">{children}</code>
  ),
  pre: ({ children }) => (
    <pre className="my-1.5 overflow-x-auto rounded-lg bg-muted/70 p-2.5 font-mono text-[11px] leading-relaxed">
      {children}
    </pre>
  ),
  table: ({ children }) => (
    <div className="my-1.5 overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-xs">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-muted/60">{children}</thead>,
  th: ({ children }) => <th className="border-b border-border px-2 py-1.5 text-left font-semibold">{children}</th>,
  td: ({ children }) => <td className="border-b border-border/60 px-2 py-1.5 align-top">{children}</td>,
};

function Markdown({ content }: { content: string }) {
  return (
    <div className="text-sm leading-relaxed [&_>*:first-child]:mt-0 [&_>*:last-child]:mb-0">
      <ReactMarkdown components={mdComponents}>{content}</ReactMarkdown>
    </div>
  );
}

function BotAvatar({ size = "sm" }: { size?: "sm" | "md" }) {
  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center rounded-lg border border-ai/25 bg-ai/15 text-ai",
        size === "sm" ? "h-7 w-7" : "h-10 w-10 rounded-xl"
      )}
    >
      <Bot className={size === "sm" ? "h-3.5 w-3.5" : "h-5 w-5"} />
    </div>
  );
}

function MessageRow({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: "easeOut" }}
      className={cn("flex items-end gap-2", isUser ? "justify-end" : "justify-start")}
    >
      {!isUser && <BotAvatar />}
      <div
        className={cn(
          "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm",
          isUser
            ? "whitespace-pre-wrap rounded-br-md bg-primary font-medium text-primary-foreground"
            : "rounded-bl-md border border-border bg-muted/40 text-foreground"
        )}
      >
        {isUser ? message.content : <Markdown content={message.content} />}
      </div>
    </motion.div>
  );
}

function TypingRow() {
  return (
    <div className="flex items-end gap-2">
      <BotAvatar />
      <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-md border border-border bg-muted/40 px-4 py-3.5">
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="h-1.5 w-1.5 rounded-full bg-muted-foreground/70"
            animate={{ y: [0, -4, 0] }}
            transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }}
          />
        ))}
      </div>
    </div>
  );
}

export function AiChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastHistoryRef = useRef<ChatMessage[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const loadedRef = useRef(false);

  // Restore persisted conversation (client-only, post-hydration).
  useEffect(() => {
    loadedRef.current = true;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ChatMessage[];
        if (Array.isArray(parsed) && parsed.every((m) => m && typeof m.content === "string" && (m.role === "user" || m.role === "assistant"))) {
          setMessages(parsed.slice(-MAX_STORED));
        }
      }
    } catch {
      // corrupted storage — start fresh
    }
  }, []);

  // Persist conversation.
  useEffect(() => {
    if (!loadedRef.current) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-MAX_STORED)));
    } catch {
      // storage full/unavailable — ignore
    }
  }, [messages]);

  // Keep the transcript pinned to the latest message.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, busy, open, error]);

  // Focus the composer when the popup opens.
  useEffect(() => {
    if (open) {
      const t = setTimeout(() => inputRef.current?.focus(), 120);
      return () => clearTimeout(t);
    }
  }, [open]);

  // Escape closes the popup.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const callAssistant = useCallback(async (history: ChatMessage[]) => {
    lastHistoryRef.current = history;
    setBusy(true);
    setError(null);
    try {
      const payload = history.slice(-MAX_HISTORY_SENT).map(({ role, content }) => ({ role, content }));
      const res = await apiPost<{ reply: string }>("/api/chat", { messages: payload });
      setMessages((m) => [
        ...m,
        { id: crypto.randomUUID(), role: "assistant", content: res.reply, ts: Date.now() },
      ]);
    } catch (e) {
      setError(
        (e as Error).message ||
          "The assistant could not be reached. Check your connection and try again."
      );
    } finally {
      setBusy(false);
    }
  }, []);

  const send = useCallback(
    async (text: string) => {
      const content = text.trim();
      if (!content || busy) return;
      const userMsg: ChatMessage = { id: crypto.randomUUID(), role: "user", content, ts: Date.now() };
      setMessages((m) => [...m, userMsg]);
      setInput("");
      await callAssistant([...messages, userMsg]);
    },
    [messages, busy, callAssistant]
  );

  // Cross-view integration: other components can ask the assistant questions.
  useEffect(() => {
    const handler = (e: Event) => {
      const question = (e as CustomEvent<{ question?: string }>).detail?.question;
      if (!question) return;
      setOpen(true);
      void send(question);
    };
    window.addEventListener(ASK_AI_EVENT, handler);
    return () => window.removeEventListener(ASK_AI_EVENT, handler);
  }, [send]);

  const reset = () => {
    setMessages([]);
    setError(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  return (
    <>
      {/* Popup panel */}
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="ClaimCheck AI assistant chat"
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            className="fixed right-4 bottom-[88px] z-50 flex h-[min(600px,calc(100dvh_-_150px))] w-[min(400px,calc(100vw_-_2rem))] flex-col overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-2xl outline-none sm:right-5 sm:w-[400px]"
          >
            {/* Header */}
            <div className="flex items-center gap-3 border-b border-border bg-gradient-to-r from-ai/10 via-transparent to-primary/10 px-4 py-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-ai to-success text-ai-foreground shadow-sm">
                <Bot className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-display text-sm font-bold tracking-tight">ClaimCheck Assistant</div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
                  </span>
                  Online · sees your live workspace data
                </div>
              </div>
              {messages.length > 0 && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 shrink-0 rounded-lg"
                  onClick={reset}
                  aria-label="Clear conversation"
                >
                  <RotateCcw className="h-4 w-4" />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 shrink-0 rounded-lg"
                onClick={() => setOpen(false)}
                aria-label="Close assistant chat"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            {/* Messages */}
            <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto scrollbar-thin px-4 py-4">
              {messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
                  <motion.div
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: "spring", stiffness: 260, damping: 20 }}
                    className="flex h-14 w-14 items-center justify-center rounded-2xl border border-ai/25 bg-ai/10 text-ai"
                  >
                    <Sparkles className="h-6 w-6" />
                  </motion.div>
                  <div>
                    <p className="font-display text-sm font-bold">Hi, I&apos;m your ClaimCheck assistant</p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      Ask me anything about warranty verification, your results, or how to use the
                      platform. I can see your live workspace data.
                    </p>
                  </div>
                  <div className="grid w-full gap-2">
                    {SUGGESTIONS.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        onClick={() => void send(s.question)}
                        className="group flex w-full items-center gap-2.5 rounded-xl border border-ai/25 bg-ai/5 px-3 py-2.5 text-left text-xs font-medium text-ai transition-colors hover:bg-ai/10 focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <s.icon className="h-4 w-4 shrink-0" />
                        <span className="flex-1">{s.label}</span>
                        <Send className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <AnimatePresence initial={false}>
                    {messages.map((m) => (
                      <MessageRow key={m.id} message={m} />
                    ))}
                  </AnimatePresence>
                  {busy && <TypingRow />}
                  {error && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="flex items-end gap-2"
                    >
                      <BotAvatar />
                      <div className="max-w-[85%] rounded-2xl rounded-bl-md border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          {error}
                        </div>
                        <button
                          type="button"
                          onClick={() => void callAssistant(lastHistoryRef.current)}
                          className="mt-1.5 font-semibold underline underline-offset-2 transition-opacity hover:opacity-80"
                        >
                          Try again
                        </button>
                      </div>
                    </motion.div>
                  )}
                </div>
              )}
            </div>

            {/* Composer */}
            <div className="border-t border-border bg-popover p-3">
              <form
                className="flex items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(input);
                }}
              >
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={input}
                  placeholder="Ask about warranties, verifications, results…"
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void send(input);
                    }
                  }}
                  className="max-h-32 min-h-10 flex-1 resize-none rounded-xl border border-input bg-card px-3.5 py-2.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 scrollbar-thin"
                  aria-label="Message the ClaimCheck assistant"
                />
                <Button
                  type="submit"
                  size="icon"
                  className="h-10 w-10 shrink-0 rounded-xl"
                  disabled={busy || input.trim().length === 0}
                  aria-label="Send message"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </Button>
              </form>
              <p className="mt-2 text-center text-[10px] leading-none text-muted-foreground/70">
                AI-powered assistant · answers may be imperfect — verify critical details
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating action button */}
      <motion.button
        type="button"
        onClick={() => setOpen((o) => !o)}
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.92 }}
        className="glow-primary fixed right-4 bottom-5 z-50 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-primary/85 text-primary-foreground shadow-xl outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:right-5"
        aria-label={open ? "Close AI assistant chat" : "Open AI assistant chat"}
        aria-expanded={open}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={open ? "close" : "open"}
            initial={{ rotate: -30, opacity: 0, scale: 0.6 }}
            animate={{ rotate: 0, opacity: 1, scale: 1 }}
            exit={{ rotate: 30, opacity: 0, scale: 0.6 }}
            transition={{ duration: 0.15 }}
            className="flex"
          >
            {open ? <X className="h-5 w-5" /> : <Bot className="h-6 w-6" />}
          </motion.span>
        </AnimatePresence>
        {!open && (
          <span className="absolute top-0.5 right-0.5 flex h-3.5 w-3.5" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
            <span className="relative inline-flex h-3.5 w-3.5 rounded-full border-2 border-background bg-success" />
          </span>
        )}
      </motion.button>
    </>
  );
}
