import "server-only";

import type { AuditPort, LedgerPort, WalletBalance } from "../ledger/index";

/** Ledger surface the disputes service needs (core port + service extra). */
export interface DisputeLedgerPort extends LedgerPort, AuditPort {
  getBalanceByOwnerCurrency(
    userId: string,
    currency: string,
    kind?: string,
  ): Promise<WalletBalance | null>;
}

/**
 * Read-only directory over wallets/merchants used to locate resolution
 * posting wallets. Implemented with Drizzle in adapters.ts.
 */
export interface DisputeDirectoryPort {
  findSystemWalletId(systemKind: string, currency: string): Promise<string | null>;
  /** System kind (`escrow`, `fee_revenue`, ...) for a wallet, if any. */
  getWalletSystemKind(walletId: string): Promise<string | null>;
  /** Merchant owner (the seller user) or null when unknown. */
  getMerchantOwnerId(merchantId: string): Promise<string | null>;
  /** Payout wallet configured on the merchant, if any. */
  getMerchantPayoutWalletId(merchantId: string): Promise<string | null>;
  /** Merchant ids owned by a user (for merchant-scoped listing). */
  listMerchantIdsForOwner(ownerUserId: string): Promise<string[]>;
}

export interface DisputeNotificationInput {
  userId: string;
  kind: string;
  title: string;
  body: string;
  href?: string;
  data?: Readonly<Record<string, string | number | boolean | null>>;
}

/**
 * Best-effort notification publishing (existing notifications service).
 * Implementations must not throw into money movement; the service
 * additionally swallows failures.
 */
export interface DisputeNotifierPort {
  publishToUser(input: DisputeNotificationInput): Promise<void>;
}
