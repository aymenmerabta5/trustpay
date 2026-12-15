import { exponentForCurrency } from "@repo/kernel";

export type DisputeErrorKey =
  | "errors.generic"
  | "errors.forbidden"
  | "errors.closed"
  | "errors.invalidAmount"
  | "errors.resolutionFailed"
  | "errors.riskBlocked"
  | "errors.notFound";

const ERROR_KEYS: Readonly<Record<string, DisputeErrorKey>> = {
  DISPUTE_FORBIDDEN: "errors.forbidden",
  DISPUTE_INVALID_TRANSITION: "errors.closed",
  DISPUTE_INVALID_AMOUNT: "errors.invalidAmount",
  DISPUTE_RESOLUTION_FAILED: "errors.resolutionFailed",
  DISPUTE_RISK_BLOCKED: "errors.riskBlocked",
  DISPUTE_NOT_FOUND: "errors.notFound",
};

export function machineErrorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const data = (error as { data?: unknown }).data;
  if (typeof data !== "object" || data === null) return null;
  const code = (data as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

export function disputeErrorKey(error: unknown): DisputeErrorKey {
  const code = machineErrorCode(error);
  return (code && ERROR_KEYS[code]) || "errors.generic";
}

export function isDisputeOpen(status: string): boolean {
  return status === "open" || status === "under_review";
}

type StatusKey = "status.open" | "status.under_review" | "status.resolved" | "status.withdrawn";
export function statusKey(status: string): StatusKey {
  if (status === "under_review" || status === "resolved" || status === "withdrawn") {
    return `status.${status}`;
  }
  return "status.open";
}

type ReasonKey =
  | "reasons.product_not_received"
  | "reasons.not_as_described"
  | "reasons.fraud"
  | "reasons.duplicate"
  | "reasons.credit_not_processed"
  | "reasons.other";
export function reasonKey(reason: string): ReasonKey {
  if (
    reason === "not_as_described" ||
    reason === "fraud" ||
    reason === "duplicate" ||
    reason === "credit_not_processed" ||
    reason === "other"
  ) {
    return `reasons.${reason}`;
  }
  return "reasons.product_not_received";
}

type ResolutionKey =
  | "admin.resolutions.resolved_buyer"
  | "admin.resolutions.resolved_seller"
  | "admin.resolutions.split";
export function resolutionKey(resolution: string): ResolutionKey {
  if (resolution === "resolved_seller" || resolution === "split") {
    return `admin.resolutions.${resolution}`;
  }
  return "admin.resolutions.resolved_buyer";
}

type ActorKey =
  | "detail.actors.buyer"
  | "detail.actors.seller"
  | "detail.actors.admin"
  | "detail.actors.party";
export function actorKey(actorKind: string): ActorKey | null {
  switch (actorKind) {
    case "buyer":
      return "detail.actors.buyer";
    case "seller":
    case "merchant":
      return "detail.actors.seller";
    case "admin":
      return "detail.actors.admin";
    case "party":
      return "detail.actors.party";
    default:
      return null;
  }
}

export function formatDisputeAmount(amountMinor: number, currency: string, locale: string): string {
  const exponent = exponentForCurrency(currency);
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(
    amountMinor / 10 ** exponent,
  );
}

export function formatDisputeDate(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

/** Only http(s) evidence links may be opened from the timeline. */
export function safeExternalUrl(value: string): string | null {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/** Parse a major-unit amount into integer minor units for the dispute currency. */
export function parseAmountToMinor(raw: string, currency: string): number | null {
  const normalized = raw.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  const exponent = exponentForCurrency(currency);
  const [whole = "", fraction = ""] = normalized.split(".");
  if (fraction.length > exponent) return null;
  const padded = (fraction + "0".repeat(exponent)).slice(0, exponent);
  const value = Number.parseInt(`${whole}${padded}`, 10);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}
