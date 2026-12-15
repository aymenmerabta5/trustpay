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

/** Grouping-only money label; the ledger amount is kept in minor units. */
export function formatMinor(amountMinor: number, currency: string, locale: string): string {
  try {
    return `${new Intl.NumberFormat(locale).format(amountMinor)} ${currency}`;
  } catch {
    return `${amountMinor} ${currency}`;
  }
}

export function formatDate(value: string | Date, locale: string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return typeof value === "string" ? value : "";
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/** `2026-12-14` for a date input, in UTC to match the statement periods. */
export function toDateInput(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function monthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export function isCurrencyCode(value: string): boolean {
  return /^[A-Za-z]{3}$/.test(value.trim());
}

export function statementRange(value: { from: string; to: string }): {
  from: string;
  to: string;
} | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value.from) || !/^\d{4}-\d{2}-\d{2}$/.test(value.to)) return null;
  const from = new Date(`${value.from}T00:00:00.000Z`);
  const to = new Date(`${value.to}T23:59:59.999Z`);
  if (
    Number.isNaN(from.getTime()) ||
    Number.isNaN(to.getTime()) ||
    from.toISOString().slice(0, 10) !== value.from ||
    to.toISOString().slice(0, 10) !== value.to ||
    from > to
  )
    return null;
  return { from: from.toISOString(), to: to.toISOString() };
}
