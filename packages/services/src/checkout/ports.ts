import "server-only";

import type { PaymentDomainEvent } from "../developer/contracts";
import type { AuditPort, LedgerPort, WalletBalance } from "../ledger/index";
import type { MerchantFeeRecord } from "./contracts";

export type { PaymentDomainEvent };

/** Ledger surface the checkout service needs (core port + service extras). */
export interface CheckoutLedgerPort extends LedgerPort, AuditPort {
  getBalanceByOwnerCurrency(
    userId: string,
    currency: string,
    kind?: string,
  ): Promise<WalletBalance | null>;
}

/**
 * Own read-only repository over `merchants` / `wallets` / `users`. A06 owns
 * the merchant service (merging in parallel), so checkout reads fee and
 * payout columns directly instead of importing that service.
 */
export interface CheckoutDirectoryPort {
  resolveMerchant(identifier: string): Promise<MerchantFeeRecord | null>;
  findMerchantByOwner(userId: string): Promise<MerchantFeeRecord | null>;
  findSystemWalletId(systemKind: string, currency: string): Promise<string | null>;
  isUserBlocked(userId: string): Promise<boolean>;
  resolveUserEmail(userId: string): Promise<string | null>;
}

/** Own fee-config port (same snapshot as the directory merchant row). */
export interface MerchantFeePort {
  getMerchantFee(identifier: string): Promise<MerchantFeeRecord | null>;
}

export interface CheckoutNotificationInput {
  userId: string;
  kind: string;
  title: string;
  body: string;
  href?: string;
  data?: Readonly<Record<string, string | number | boolean | null>>;
}

/** Best-effort in-app notifications (existing notifications service). */
export interface CheckoutNotifierPort {
  publishToUser(input: CheckoutNotificationInput): Promise<void>;
}

/**
 * Best-effort developer fan-out after money commits (`payment.completed`
 * webhooks/email via `@repo/services/developer` `publishPaymentEvent`).
 */
export interface CheckoutEventPort {
  publishPaymentEvent(event: PaymentDomainEvent): Promise<void>;
}

/**
 * Customer-protection gate applied while posting a checkout payment (daily
 * limit and frozen account). The safety capability implements it; checkout
 * only depends on this port. It throws an error carrying a string `code`
 * (`SAFETY_DAILY_LIMIT_EXCEEDED`, `SAFETY_ACCOUNT_FROZEN`, ...) when the
 * payment must not be posted.
 */
export interface CheckoutSafetyPort {
  assertPaymentAllowed(
    actor: { userId: string; role?: string | null },
    input: { amountMinor: number; currency: string },
  ): Promise<unknown>;
}

/**
 * QR fraud detector surface for the customer payment path. The adapter derives
 * every entity id from server state (session/merchant/actor), so the caller
 * cannot hand-enter velocity or impersonate another subject.
 */
export interface CheckoutFraudPort {
  assess(input: {
    actor: { userId: string; role?: string | null };
    subjectId: string;
    merchantId: string;
    amountMinor: number;
    currency: string;
    ipAddress?: string | null;
    userAgent?: string | null;
    deviceId?: string | null;
    qrId?: string | null;
  }): Promise<{
    assessmentId: string;
    decision: "approve" | "review" | "block";
    action: "approve" | "review" | "challenge" | "hold" | "block";
    challengeIntent: { kind: string; action: string; reason: string } | null;
    reasonCodes: string[];
  }>;
}

/**
 * Server-issued step-up challenge for a checkout session. The client never
 * asserts completion: it presents the one-time challenge id plus the OTP, and
 * this port verifies (and atomically consumes) it server-side.
 */
export interface CheckoutChallengePort {
  issue(input: {
    actor: { userId: string; role?: string | null };
    sessionId: string;
    amountMinor: number;
    currency: string;
    ipAddress?: string | null;
    userAgent?: string | null;
    score?: number;
    action: "challenge" | "hold";
  }): Promise<{ challengeId: string; expiresAt: Date; otpCode: string | null }>;
  verify(input: {
    actor: { userId: string; role?: string | null };
    sessionId: string;
    challengeId: string;
    code: string;
  }): Promise<{ challengeId: string; verified: boolean }>;
}
