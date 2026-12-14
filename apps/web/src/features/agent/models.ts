export type AgentStarterId = "tour" | "walletTransfers" | "merchantLinks" | "disputesRisk";

export interface AgentStarterTopic {
  readonly id: AgentStarterId;
}

export const AGENT_STARTER_TOPICS: readonly AgentStarterTopic[] = [
  { id: "tour" },
  { id: "walletTransfers" },
  { id: "merchantLinks" },
  { id: "disputesRisk" },
] as const;

export interface AgentQuickLink {
  readonly href: string;
  readonly key: "wallet" | "send" | "request" | "merchant" | "disputes" | "statements";
}

export const AGENT_QUICK_LINKS: readonly AgentQuickLink[] = [
  { href: "/wallet", key: "wallet" },
  { href: "/send", key: "send" },
  { href: "/request", key: "request" },
  { href: "/merchant", key: "merchant" },
  { href: "/disputes", key: "disputes" },
  { href: "/settings/statements", key: "statements" },
] as const;

export type AgentErrorKind = "unauthenticated" | "rateLimited" | "configuration" | "generic";

export interface FormattedAgentError {
  readonly kind: AgentErrorKind;
  readonly detail: string;
}

export function formatAgentError(error: unknown): FormattedAgentError {
  const detail = error instanceof Error ? error.message : String(error);
  const normalized = detail.toLowerCase();

  if (
    normalized.includes("401") ||
    normalized.includes("unauthorized") ||
    normalized.includes("sign in")
  ) {
    return { kind: "unauthenticated", detail };
  }
  if (
    normalized.includes("429") ||
    normalized.includes("rate") ||
    normalized.includes("concurrency")
  ) {
    return { kind: "rateLimited", detail };
  }
  if (
    normalized.includes("gateway") ||
    normalized.includes("secret") ||
    normalized.includes("503") ||
    normalized.includes("501")
  ) {
    return { kind: "configuration", detail };
  }
  return { kind: "generic", detail };
}
