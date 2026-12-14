import { formatCompactWalletAmount, formatWalletAmount } from "@/features/wallet/model";

export { formatCompactWalletAmount, formatWalletAmount };

export const ADMIN_RANGES = [7, 30, 90] as const;
export type AdminRange = (typeof ADMIN_RANGES)[number];

export function formatOverviewTime(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

/** Short UTC day for chart ticks. */
export function formatChartDay(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00.000Z`));
}

export function percent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

export function prettyAction(action: string): string {
  return action.replaceAll(".", " · ").replaceAll("_", " ");
}

export function shortId(id: string): string {
  return id.length > 10 ? id.slice(0, 8) : id;
}

export const DECISION_TONES = {
  allow: { dot: "bg-success", text: "text-success", badge: "secondary" },
  challenge: { dot: "bg-chart-2", text: "text-chart-2", badge: "default" },
  hold: { dot: "bg-warning", text: "text-warning", badge: "outline" },
  block: { dot: "bg-destructive", text: "text-destructive", badge: "destructive" },
} as const;

export type DecisionKey = keyof typeof DECISION_TONES;

export function decisionTone(decision: string) {
  return DECISION_TONES[decision as DecisionKey] ?? DECISION_TONES.allow;
}
