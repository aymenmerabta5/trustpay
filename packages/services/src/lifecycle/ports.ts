import "server-only";

import type {
  AuditPort,
  CreateHoldInput,
  LedgerPort,
  PostedTransaction,
  WalletBalance,
  WalletHold,
} from "../ledger/index";

export type { CreateHoldInput, PostedTransaction, WalletBalance, WalletHold };

/** Ledger surface the lifecycle service needs (core port + service extras). */
export interface LifecycleLedgerPort extends LedgerPort, AuditPort {
  captureHold(input: {
    holdId: string;
    destinationWalletId: string;
    idempotencyKey: string;
    actorUserId?: string | null;
  }): Promise<WalletHold>;
  getBalanceByOwnerCurrency(
    userId: string,
    currency: string,
    kind?: string,
  ): Promise<WalletBalance | null>;
}

export interface MerchantSnapshot {
  id: string;
  ownerUserId: string;
  payoutWalletId: string | null;
  currency: string;
  feeBps: number;
  feeFixedMinor: number;
  status: string;
}

/**
 * Read-only directory over `merchants`, `disputes` and system wallets.
 * Implemented with Drizzle in adapters.ts; the merchant/disputes services
 * (A06/A09, parallel Wave 2) are not imported.
 */
export interface LifecycleDirectoryPort {
  findSystemWalletId(systemKind: string, currency: string): Promise<string | null>;
  getMerchant(merchantId: string): Promise<MerchantSnapshot | null>;
  /** True when an open (non-resolved) dispute exists on the payment. */
  hasOpenDispute(input: {
    transferId?: string | null;
    checkoutSessionId?: string | null;
    invoiceId?: string | null;
  }): Promise<boolean>;
}

export interface LifecycleNotificationInput {
  userId: string;
  kind: string;
  title: string;
  body: string;
  href?: string;
  data?: Readonly<Record<string, string | number | boolean | null>>;
}

/** Best-effort notification publishing (existing notifications service). */
export interface LifecycleNotifierPort {
  publishToUser(input: LifecycleNotificationInput): Promise<void>;
}
