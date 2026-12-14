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
