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

/** Ledger surface the transfers service needs (core port + service extras). */
export interface TransferLedgerPort extends LedgerPort, AuditPort {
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

export interface ResolvedRecipient {
  userId: string;
  username: string | null;
  displayName: string | null;
  email: string | null;
}

/**
 * Read-only directory over `user_profiles` / `users` / `contacts` used to
 * resolve a recipient identifier (`@username`, email, phone, contact) and
 * to locate system wallets. Implemented with Drizzle in adapters.ts; the
 * profiles service (A02) is not imported (it merges in parallel).
 */
export interface TransferDirectoryPort {
  resolveRecipient(identifier: string, senderUserId: string): Promise<ResolvedRecipient | null>;
  /** True when the user account is banned/suspended. */
  isUserBlocked(userId: string): Promise<boolean>;
  findSystemWalletId(systemKind: string, currency: string): Promise<string | null>;
}

export interface TransferNotificationInput {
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
export interface TransferNotifierPort {
  publishToUser(input: TransferNotificationInput): Promise<void>;
}

/**
 * Customer-protection gate (daily limit, frozen account) enforced while a
 * payment is being posted. It throws an error carrying a string `code`
 * (`SAFETY_DAILY_LIMIT_EXCEEDED`, `SAFETY_ACCOUNT_FROZEN`, ...) when the
 * payment must not be posted.
 */
export interface TransferSafetyPort {
  assertPaymentAllowed(
    actor: { userId: string; role?: string | null },
    input: { amountMinor: number; currency: string },
  ): Promise<unknown>;
}
