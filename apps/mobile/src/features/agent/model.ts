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

/**
 * Splits streamed Markdown into plain text and fenced code segments. An
 * unterminated fence (the model is still streaming) becomes a code segment, so
 * partial answers never flash raw backticks. Inline Markdown stays verbatim.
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

export type AgentStarterId = "tour" | "walletTransfers" | "merchantLinks" | "disputesRisk";

/** Suggested questions, in the same order as the guided introduction. */
export const AGENT_STARTERS: readonly AgentStarterId[] = [
  "tour",
  "walletTransfers",
  "merchantLinks",
  "disputesRisk",
] as const;
