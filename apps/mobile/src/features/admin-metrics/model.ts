import { formatAmountMinor } from "@repo/kernel";
import type { AdminNativeKey } from "@/features/admin-users/messages";

export const ADMIN_RANGES = [7, 30, 90] as const;
export type AdminRange = (typeof ADMIN_RANGES)[number];

export function formatOverviewAmount(
  amountMinor: number,
  currency: string,
  locale: string,
): string {
  return formatAmountMinor(amountMinor, currency, locale);
}

export function formatOverviewTime(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function formatOverviewDay(date: string, locale: string): string {
  const parsed = new Date(`${date}T12:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(parsed);
}

export function prettyAction(action: string): string {
  return action.replaceAll(".", " · ").replaceAll("_", " ");
}

export function shortId(id: string): string {
  return id.length > 10 ? id.slice(0, 8) : id;
}

export function riskDecisionLabelKey(decision: string): AdminNativeKey {
  switch (decision) {
    case "challenge":
      return "fraud.decisions.challenge";
    case "hold":
      return "fraud.decisions.hold";
    case "block":
      return "fraud.decisions.block";
    default:
      return "fraud.decisions.allow";
  }
}

export function decisionVariant(
  decision: string,
): "default" | "secondary" | "destructive" | "outline" {
  if (decision === "allow") return "secondary";
  if (decision === "block") return "destructive";
  return "outline";
}
