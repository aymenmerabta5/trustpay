import { DisputeError } from "./errors";

/**
 * Pure dispute policy: state machine, buyer-protection eligibility, and
 * the resolution ledger plan. No `server-only`/DB imports so this is
 * directly `bun test`-able.
 *
 * Frozen reason codes come from the Wave-0 API contract
 * (`packages/api/src/disputes/schemas.ts`). The A09 brief names
 * `item_not_received` / `unauthorized` / `duplicate_charge`; those map to
 * the frozen `product_not_received` / `fraud` / `duplicate` codes.
 *
 * State machine (`disputes.status`, frozen column):
 *   open -> under_review (escalate) -> resolved (admin decision)
 *   open -> resolved (admin decision without a party escalation)
 *   open -> withdrawn (opener, service-level; API exposure needs a
 *     contract addition — see integrator notes)
 * Terminal states (`resolved`, `withdrawn`) accept no further transitions.
 * Evidence/messages from parties are accepted only while `open`; admins
 * may add messages in any non-terminal state.
 *
 * Resolution money policy (LEDGER.md fee model, integer minor units):
 * - `gross` is the original payment amount, `fee` its snapshotted fee,
 *   `net = gross - fee`, `D` the disputed amount (1..gross).
 * - Checkout/invoice payments are escrow-backed: the net sits in the
 *   system `escrow` wallet until payout, so refunds/releases debit escrow.
 * - P2P transfers already delivered `net` to the recipient, so a buyer
 *   refund debits the recipient wallet; a seller win needs no posting.
 * - The buyer refund is grossed up: it is sourced from the
 *   escrow/recipient net slice first (`min(D, net)`), then from the
 *   `fee_revenue` wallet for any remainder, so a full refund returns the
 *   buyer's whole gross payment. In a split the seller is credited only
 *   the remaining net slice — the fee slice refunded to the buyer is not
 *   also paid to the seller.
 */

export const DISPUTE_STATUSES = ["open", "under_review", "resolved", "withdrawn"] as const;
export type DisputeStatus = (typeof DISPUTE_STATUSES)[number];

export const DISPUTE_REASON_CODES = [
  "product_not_received",
  "not_as_described",
  "fraud",
  "duplicate",
  "credit_not_processed",
  "other",
] as const;
export type DisputeReasonCode = (typeof DISPUTE_REASON_CODES)[number];

export const DISPUTE_RESOLUTIONS = ["resolved_buyer", "resolved_seller", "split"] as const;
export type DisputeResolution = (typeof DISPUTE_RESOLUTIONS)[number];

/** Buyer-protection eligibility window after the payment completed. */
export const DISPUTE_ELIGIBILITY_DAYS = 180;
/** Days the parties/admin have to respond before the dispute `due_at`. */
export const DISPUTE_RESPONSE_DAYS = 30;

export function isDisputeReasonCode(value: string): value is DisputeReasonCode {
  return (DISPUTE_REASON_CODES as readonly string[]).includes(value);
}

export function isTerminalDisputeStatus(status: string): boolean {
  return status === "resolved" || status === "withdrawn";
}

/** True when `from -> to` is a legal state-machine transition. */
export function canTransitionDispute(from: string, to: DisputeStatus): boolean {
  if (isTerminalDisputeStatus(from)) return false;
  switch (to) {
    case "under_review":
      return from === "open";
    case "withdrawn":
      return from === "open";
    case "resolved":
      return from === "open" || from === "under_review";
  }
  return false;
}

/** Parties may add evidence/messages only while the dispute is `open`. */
export function canPartyContribute(status: string): boolean {
  return status === "open";
}

/** Admins may add messages (not evidence gating) in non-terminal states. */
export function canAdminContribute(status: string): boolean {
  return !isTerminalDisputeStatus(status);
}

export function normalizeCurrencyCode(currency: string): string {
  const normalized = currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalized)) {
    throw new DisputeError("DISPUTE_INVALID_INPUT", "Currency code is invalid");
  }
  return normalized;
}

export function assertPositiveAmountMinor(amountMinor: number): void {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new DisputeError(
      "DISPUTE_INVALID_AMOUNT",
      "Amount must be a positive integer number of minor units",
    );
  }
}

export function assertDisputeAmountWithinPayment(
  disputeAmountMinor: number,
  paymentAmountMinor: number,
): void {
  assertPositiveAmountMinor(disputeAmountMinor);
  if (!Number.isSafeInteger(paymentAmountMinor) || paymentAmountMinor <= 0) {
    throw new DisputeError("DISPUTE_INVALID_AMOUNT", "Payment amount is invalid");
  }
  if (disputeAmountMinor > paymentAmountMinor) {
    throw new DisputeError(
      "DISPUTE_INVALID_AMOUNT",
      "Disputed amount exceeds the original payment amount",
    );
  }
}

/**
 * Eligibility: the payment must have completed within the buyer-protection
 * window. Returns false for missing/future completion times.
 */
export function isWithinEligibilityWindow(
  completedAt: Date | null,
  now: Date,
  eligibilityDays: number = DISPUTE_ELIGIBILITY_DAYS,
): boolean {
  if (!completedAt || Number.isNaN(completedAt.getTime())) return false;
  const ageMs = now.getTime() - completedAt.getTime();
  if (ageMs < 0) return false;
  return ageMs <= eligibilityDays * 24 * 60 * 60 * 1000;
}

export function computeDisputeDueAt(now: Date): Date {
  return new Date(now.getTime() + DISPUTE_RESPONSE_DAYS * 24 * 60 * 60 * 1000);
}

const EVIDENCE_URL_PATTERN = /^(https?:\/\/|\/)[^\s]{1,2047}$/;

/** Evidence links must be absolute http(s) URLs or site-relative paths. */
export function assertValidEvidenceUrl(evidenceUrl: string | undefined | null): string | null {
  if (evidenceUrl === undefined || evidenceUrl === null) return null;
  const trimmed = evidenceUrl.trim();
  if (!trimmed) return null;
  if (trimmed.length > 2048 || !EVIDENCE_URL_PATTERN.test(trimmed) || trimmed.startsWith("//")) {
    throw new DisputeError("DISPUTE_INVALID_INPUT", "Evidence URL is invalid");
  }
  return trimmed;
}

export type ResolutionLegRole = "buyer" | "seller" | "escrow" | "payee" | "fee_revenue";

export interface ResolutionLeg {
  role: ResolutionLegRole;
  amountMinor: number;
}

export interface ResolutionPlan {
  /** Balanced legs; empty means no ledger posting is needed. */
  legs: ResolutionLeg[];
  /** Amount credited to the buyer (opener) wallet. */
  buyerAmountMinor: number;
  /** Amount credited to the seller wallet as part of this posting. */
  sellerCreditedMinor: number;
}

export interface ResolutionPlanInput {
  grossMinor: number;
  feeMinor: number;
  disputeAmountMinor: number;
  resolution: DisputeResolution;
  /** Buyer share for `split` resolutions (required there). */
  buyerAmountMinor?: number;
  /** True for checkout/invoice payments whose net sits in escrow. */
  escrowBacked: boolean;
}

function pushLeg(legs: ResolutionLeg[], role: ResolutionLegRole, amountMinor: number): void {
  if (amountMinor !== 0) legs.push({ role, amountMinor });
}

/**
 * Computes the balanced resolution posting legs. Roles are mapped to
 * wallet ids by the service; `escrow` and `payee` are debit roles,
 * `buyer`/`seller`/`fee_revenue` (debit) follow the sign in the leg.
 */
export function computeResolutionPlan(input: ResolutionPlanInput): ResolutionPlan {
  const { grossMinor, feeMinor, disputeAmountMinor: disputed, resolution } = input;
  assertDisputeAmountWithinPayment(disputed, grossMinor);
  if (!Number.isSafeInteger(feeMinor) || feeMinor < 0 || feeMinor > grossMinor) {
    throw new DisputeError("DISPUTE_INVALID_AMOUNT", "Payment fee is invalid");
  }
  const net = grossMinor - feeMinor;
  const sourceRole: ResolutionLegRole = input.escrowBacked ? "escrow" : "payee";
  const netSlice = Math.min(disputed, net);
  const legs: ResolutionLeg[] = [];

  if (resolution === "resolved_buyer") {
    pushLeg(legs, sourceRole, -netSlice);
    pushLeg(legs, "fee_revenue", -(disputed - netSlice));
    pushLeg(legs, "buyer", disputed);
    return { legs, buyerAmountMinor: disputed, sellerCreditedMinor: 0 };
  }

  if (resolution === "resolved_seller") {
    if (!input.escrowBacked) {
      // Seller already holds the net; release is a no-op posting.
      return { legs: [], buyerAmountMinor: 0, sellerCreditedMinor: 0 };
    }
    pushLeg(legs, "escrow", -netSlice);
    pushLeg(legs, "seller", netSlice);
    return { legs, buyerAmountMinor: 0, sellerCreditedMinor: netSlice };
  }

  // split
  const buyerAmount = input.buyerAmountMinor;
  if (
    buyerAmount === undefined ||
    !Number.isSafeInteger(buyerAmount) ||
    buyerAmount <= 0 ||
    buyerAmount >= disputed
  ) {
    throw new DisputeError(
      "DISPUTE_INVALID_AMOUNT",
      "A split resolution requires a buyer amount between 1 and the disputed amount minus 1",
    );
  }
  const buyerFromNet = Math.min(buyerAmount, netSlice);
  const buyerFromFee = buyerAmount - buyerFromNet;
  pushLeg(legs, sourceRole, -buyerFromNet);
  pushLeg(legs, "fee_revenue", -buyerFromFee);
  pushLeg(legs, "buyer", buyerAmount);
  let sellerCredited = 0;
  if (input.escrowBacked) {
    sellerCredited = netSlice - buyerFromNet;
    pushLeg(legs, "escrow", -sellerCredited);
    pushLeg(legs, "seller", sellerCredited);
  }
  // For transfers the seller share stays in the payee wallet untouched.
  return { legs, buyerAmountMinor: buyerAmount, sellerCreditedMinor: sellerCredited };
}
