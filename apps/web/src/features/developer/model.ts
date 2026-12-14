export const WEBHOOK_EVENT_OPTIONS = [
  "payment.completed",
  "payment.sent",
  "payment.held",
  "payment.failed",
  "payment.request_paid",
  "refund.created",
  "payout.completed",
  "dispute.opened",
  "dispute.updated",
  "security.challenge",
  "security.alert",
  "*",
] as const;

export const API_KEY_SCOPE_OPTIONS = ["read", "payments", "webhooks"] as const;

export function parseEventList(value: string): string[] {
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .slice(0, 64);
}

export function formatMinorAsPlain(amountMinor: number, currency: string): string {
  return `${amountMinor} ${currency}`;
}
