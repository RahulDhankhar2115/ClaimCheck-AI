// ClaimCheck AI — AI assistant chat endpoint.
// Backend-only z-ai-web-dev-sdk usage (never imported client-side).

import { NextRequest, NextResponse } from "next/server";
import { buildAssistantSystemPrompt } from "@/lib/server/assistant";
import { requireSessionOr401 } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

interface IncomingMessage {
  role: "user" | "assistant";
  content: string;
}

const MAX_MESSAGES = 24;
const MAX_CONTENT_CHARS = 2000;
const MAX_HISTORY_SENT = 14;

export async function POST(req: NextRequest) {
  const auth = await requireSessionOr401(req);
  if (auth instanceof NextResponse) return auth;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const { messages: raw } = (body ?? {}) as { messages?: unknown };
  if (!Array.isArray(raw) || raw.length === 0) {
    return NextResponse.json({ error: '"messages" must be a non-empty array.' }, { status: 400 });
  }
  if (raw.length > MAX_MESSAGES) {
    return NextResponse.json({ error: `Too many messages (max ${MAX_MESSAGES}).` }, { status: 400 });
  }

  const messages: IncomingMessage[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) {
      return NextResponse.json({ error: "Each message must be an object." }, { status: 400 });
    }
    const { role, content } = item as { role?: unknown; content?: unknown };
    if (role !== "user" && role !== "assistant") {
      return NextResponse.json({ error: 'Message role must be "user" or "assistant".' }, { status: 400 });
    }
    if (typeof content !== "string" || !content.trim()) {
      return NextResponse.json({ error: "Message content must be a non-empty string." }, { status: 400 });
    }
    if (content.length > MAX_CONTENT_CHARS) {
      return NextResponse.json(
        { error: `Message too long (max ${MAX_CONTENT_CHARS} characters).` },
        { status: 400 }
      );
    }
    messages.push({ role, content: content.trim() });
  }

  if (messages[messages.length - 1].role !== "user") {
    return NextResponse.json({ error: "The last message must come from the user." }, { status: 400 });
  }

  try {
    const systemPrompt = await buildAssistantSystemPrompt(auth.user.id);
    const { default: ZAI } = await import("z-ai-web-dev-sdk");
    const zai = await ZAI.create();
    // Per LLM skill guidance: system prompt is passed as the first
    // assistant-role message; thinking disabled for standard completions.
    const history = messages.slice(-MAX_HISTORY_SENT);
    const completion = await zai.chat.completions.create({
      messages: [
        { role: "assistant", content: systemPrompt },
        ...history.map((m) => ({ role: m.role, content: m.content })),
      ],
      thinking: { type: "disabled" },
    });
    const reply = completion?.choices?.[0]?.message?.content;
    if (typeof reply !== "string" || !reply.trim()) {
      throw new Error("The assistant returned an empty response.");
    }
    return NextResponse.json({ reply: reply.trim() });
  } catch (e) {
    console.error("[api/chat]", (e as Error)?.message ?? e);
    return NextResponse.json(
      { error: "The AI assistant is unavailable right now — please try again in a moment." },
      { status: 502 }
    );
  }
}
