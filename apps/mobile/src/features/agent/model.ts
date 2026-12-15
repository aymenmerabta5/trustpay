export interface ChatMessage {
  readonly id: number;
  readonly role: "assistant" | "user";
  readonly text: string;
}
export type ConversationEvent = { kind: "user" | "assistant"; id: number; text: string };
export function conversationReducer(
  messages: readonly ChatMessage[],
  event: ConversationEvent,
): readonly ChatMessage[] {
  if (event.kind === "user") return [...messages, { id: event.id, role: "user", text: event.text }];
  return messages.some((message) => message.id === event.id)
    ? messages.map((message) =>
        message.id === event.id ? { ...message, text: event.text } : message,
      )
    : [...messages, { id: event.id, role: "assistant", text: event.text }];
}

export interface AgentTextSegment {
  readonly kind: "text" | "code";
  readonly text: string;
}

export interface AgentInlineSegment {
  readonly kind: "text" | "bold" | "italic" | "code";
  readonly text: string;
}

const INLINE_MARKDOWN = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*|_[^_\n]+_)/g;

/**
 * Splits a text run into the inline Markdown the native transcript styles:
 * bold, italic and inline code. Block structure stays plain text.
 */
export function parseAgentInline(text: string): readonly AgentInlineSegment[] {
  const segments: AgentInlineSegment[] = [];
  let lastIndex = 0;
  for (const match of text.matchAll(INLINE_MARKDOWN)) {
    const index = match.index ?? 0;
    if (index > lastIndex) segments.push({ kind: "text", text: text.slice(lastIndex, index) });
    const token = match[0];
    const kind = token.startsWith("**") ? "bold" : token.startsWith("`") ? "code" : "italic";
    const markerLength = kind === "bold" ? 2 : 1;
    segments.push({ kind, text: token.slice(markerLength, token.length - markerLength) });
    lastIndex = index + token.length;
  }
  if (lastIndex < text.length) segments.push({ kind: "text", text: text.slice(lastIndex) });
  return segments;
}

/**
 * Splits streamed Markdown into plain text and fenced code segments. An
 * unterminated fence (the model is still streaming) becomes a code segment, so
 * partial answers never flash raw backticks. Text segments still carry inline
 * Markdown for `parseAgentInline`.
 */
export function splitAgentMarkdown(text: string): readonly AgentTextSegment[] {
  const segments: AgentTextSegment[] = [];
  const fence = /```[^\n]*\n([\s\S]*?)(?:```|$)/g;
  let lastIndex = 0;
  for (const match of text.matchAll(fence)) {
    const start = match.index ?? 0;
    if (start > lastIndex) segments.push({ kind: "text", text: text.slice(lastIndex, start) });
    segments.push({ kind: "code", text: match[1] ?? "" });
    lastIndex = start + match[0].length;
  }
  if (lastIndex < text.length) segments.push({ kind: "text", text: text.slice(lastIndex) });
  return segments;
}

export type AgentErrorKind = "unauthenticated" | "rateLimited" | "configuration" | "generic";

/**
 * Maps a transport error to the friendly error copy shared with web
 * (`agent.errors.*`). Status codes win over message matching when present.
 */
export function agentErrorKind(error: Error | null): AgentErrorKind {
  if (!error) return "generic";
  const status = Reflect.get(error, "status");
  const detail = error.message.toLowerCase();
  if (
    status === 401 ||
    detail.includes("401") ||
    detail.includes("unauthorized") ||
    detail.includes("sign in")
  ) {
    return "unauthenticated";
  }
  if (
    status === 429 ||
    detail.includes("429") ||
    detail.includes("rate") ||
    detail.includes("concurrency")
  ) {
    return "rateLimited";
  }
  if (
    status === 503 ||
    status === 501 ||
    detail.includes("gateway") ||
    detail.includes("secret") ||
    detail.includes("503") ||
    detail.includes("501")
  ) {
    return "configuration";
  }
  return "generic";
}

export type AgentStarterId = "tour" | "walletTransfers" | "merchantLinks" | "disputesRisk";

/** Suggested questions, in the same order as the guided introduction. */
export const AGENT_STARTERS: readonly AgentStarterId[] = [
  "tour",
  "walletTransfers",
  "merchantLinks",
  "disputesRisk",
] as const;
