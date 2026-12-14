import { formatAmountMinor } from "@repo/kernel";
import type { AdminNativeKey } from "@/features/admin-users/messages";
import { formatEventTime } from "./model";
import type { AnalystDisposition, AnalystQueueItem, AnalystQueueStatus } from "./types";

/** Pure model for the analyst queue workspace. No React, routing or network access. */

export const ANALYST_STATUS_FILTERS: readonly (AnalystQueueStatus | null)[] = [
  null,
  "pending",
  "in_review",
  "decided",
  "escalated",
  "expired",
];

export const ANALYST_DISPOSITIONS: readonly AnalystDisposition[] = [
  "confirmed_fraud",
  "legitimate",
  "escalated",
];

export function formatAnalystAmount(
  amountMinor: number | null,
  currency: string | null,
  locale: string,
): string | null {
  if (amountMinor === null || currency === null) return null;
  return formatAmountMinor(amountMinor, currency, locale);
}

export function formatAnalystTime(iso: string | null, locale: string): string {
  return iso ? formatEventTime(iso, locale) : "—";
}

export function formatAnalystScore(score: number | null): string {
  return score === null ? "—" : score.toFixed(4);
}

/** Expected loss is denominated in DZD (minor units are centimes). */
export function formatAnalystExpectedLoss(
  amountMinor: number | null,
  locale: string,
): string | null {
  if (amountMinor === null) return null;
  return formatAmountMinor(amountMinor, "DZD", locale);
}

export function costActionKey(action: string | null): AdminNativeKey {
  switch (action) {
    case "approve":
      return "analystQueue.costActions.approve";
    case "challenge":
      return "analystQueue.costActions.challenge";
    case "hold":
      return "analystQueue.costActions.hold";
    case "block":
      return "analystQueue.costActions.block";
    default:
      return "analystQueue.costActions.review";
  }
}

export function amountBandKey(band: string | null): AdminNativeKey {
  switch (band) {
    case "micro":
      return "analystQueue.costBands.micro";
    case "low":
      return "analystQueue.costBands.low";
    case "medium":
      return "analystQueue.costBands.medium";
    case "high":
      return "analystQueue.costBands.high";
    case "very_high":
      return "analystQueue.costBands.very_high";
    default:
      return "analystQueue.costBands.unknown";
  }
}

export function costActionVariant(action: string | null): "destructive" | "secondary" | "outline" {
  if (action === "block") return "destructive";
  if (action === "hold" || action === "challenge") return "secondary";
  return "outline";
}

export function formatAnalystRate(value: number | null): string {
  return value === null ? "—" : `${(value * 100).toFixed(1)}%`;
}

export function formatAnalystThresholds(
  review: number | null,
  block: number | null,
): string | null {
  if (review === null || block === null) return null;
  return `${review.toFixed(3)} / ${block.toFixed(3)}`;
}

export function queueStatusKey(status: string): AdminNativeKey {
  switch (status) {
    case "in_review":
      return "analystQueue.status.in_review";
    case "decided":
      return "analystQueue.status.decided";
    case "escalated":
      return "analystQueue.status.escalated";
    case "expired":
      return "analystQueue.status.expired";
    default:
      return "analystQueue.status.pending";
  }
}

export function queueDecisionKey(decision: string): AdminNativeKey {
  switch (decision) {
    case "block":
      return "analystQueue.decision.block";
    case "review":
      return "analystQueue.decision.review";
    default:
      return "analystQueue.decision.approve";
  }
}

export function dispositionKey(disposition: string): AdminNativeKey {
  switch (disposition) {
    case "confirmed_fraud":
      return "analystQueue.disposition.confirmed_fraud";
    case "escalated":
      return "analystQueue.disposition.escalated";
    default:
      return "analystQueue.disposition.legitimate";
  }
}

export function queueActionKey(action: string): AdminNativeKey {
  switch (action) {
    case "claim":
      return "analystQueue.action.claim";
    case "assign":
      return "analystQueue.action.assign";
    case "release":
      return "analystQueue.action.release";
    case "set_disposition":
      return "analystQueue.action.set_disposition";
    case "escalate":
      return "analystQueue.action.escalate";
    case "reopen":
      return "analystQueue.action.reopen";
    case "override":
      return "analystQueue.action.override";
    case "expire":
      return "analystQueue.action.expire";
    case "rescore":
      return "analystQueue.action.rescore";
    default:
      return "analystQueue.action.import";
  }
}

export function queueDecisionVariant(decision: string): "destructive" | "secondary" | "outline" {
  if (decision === "block") return "destructive";
  if (decision === "review") return "secondary";
  return "outline";
}

export function queueStatusVariant(
  status: string,
): "default" | "secondary" | "destructive" | "outline" {
  if (status === "escalated") return "destructive";
  if (status === "in_review") return "secondary";
  if (status === "decided" || status === "expired") return "outline";
  return "default";
}

export function dispositionVariant(
  disposition: string | null,
): "default" | "secondary" | "destructive" | "outline" {
  if (disposition === "confirmed_fraud") return "destructive";
  if (disposition === "legitimate") return "secondary";
  if (disposition === "escalated") return "outline";
  return "default";
}

export function analystOutcomeKey(
  item: Pick<AnalystQueueItem, "dispositionSource" | "finalLabel">,
): AdminNativeKey {
  if (item.dispositionSource === "simulated") return "analystQueue.outcomeLabel.simulated";
  if (item.finalLabel === 1) return "analystQueue.outcomeLabel.confirmed";
  if (item.finalLabel === 0) return "analystQueue.outcomeLabel.legitimate";
  return "analystQueue.outcomeLabel.open";
}

export interface AnalystActionAvailability {
  claim: boolean;
  release: boolean;
  decide: boolean;
  escalate: boolean;
  reopen: boolean;
}

export const NO_ANALYST_ACTIONS: AnalystActionAvailability = {
  claim: false,
  release: false,
  decide: false,
  escalate: false,
  reopen: false,
};

/** Which lifecycle actions the service accepts for a queue status. */
export function analystActionAvailability(status: string): AnalystActionAvailability {
  switch (status) {
    case "pending":
      return { claim: true, release: false, decide: false, escalate: false, reopen: false };
    case "in_review":
      return { claim: false, release: true, decide: true, escalate: true, reopen: false };
    case "decided":
    case "escalated":
    case "expired":
      return { claim: false, release: false, decide: false, escalate: false, reopen: true };
    default:
      return NO_ANALYST_ACTIONS;
  }
}

/** Comma-separated analyst input -> unique reason codes (undefined when empty). */
export function parseReasonCodes(raw: string): string[] | undefined {
  const codes = raw
    .split(",")
    .map((code) => code.trim())
    .filter(Boolean);
  const unique = [...new Set(codes)];
  return unique.length > 0 ? unique : undefined;
}
