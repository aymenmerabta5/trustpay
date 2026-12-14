import "server-only";

import type { Money } from "@repo/kernel";

export type { Money };

export type JsonRecord = Readonly<Record<string, string | number | boolean | null>>;

export interface ActorContext {
  userId: string;
  role?: string | null;
}

/** Transport actor for payments procedures (populated in ApiContext). */
export type PaymentsActor = ActorContext;
/** Transport actor for risk/admin procedures (populated in ApiContext). */
export type RiskActor = ActorContext;

export type WalletKind = "user" | "system" | "lab";
export type SystemWalletKind = "clearing" | "fee_revenue" | "escrow" | "lab_funding";

export interface LedgerEntryInput {
  walletId: string;
  amountMinor: number;
  currency: string;
  kind?: string;
}

export interface PostTransactionInput {
  /** e.g. transfer | topup | withdrawal | checkout | refund | dispute | escrow | payout | lab */
  kind: string;
  currency: string;
  entries: readonly LedgerEntryInput[];
  idempotencyKey: string;
  actorUserId?: string | null;
  referenceType?: string | null;
  referenceId?: string | null;
  meta?: Readonly<Record<string, unknown>>;
  /** Only for internal adjustments; user wallets never go negative otherwise. */
  allowNegativeUserWallets?: boolean;
}

export interface PostedLedgerEntry {
  id: string;
  transactionId: string;
  walletId: string;
  amountMinor: number;
  currency: string;
  kind: string;
  sequence: number;
  balanceAfterMinor: number;
  createdAt: Date;
}

export interface PostedTransaction {
  id: string;
  kind: string;
  currency: string;
  idempotencyKey: string;
  replayed: boolean;
  createdAt: Date;
  entries: PostedLedgerEntry[];
}

export interface WalletBalance {
  walletId: string;
  ownerUserId: string | null;
  kind: string;
  systemKind: string | null;
  currency: string;
  balanceMinor: number;
  heldMinor: number;
  availableMinor: number;
  status: string;
}

export interface CreateHoldInput {
  walletId: string;
  amountMinor: number;
  currency: string;
  reason: string;
  idempotencyKey?: string | null;
  expiresAt?: Date | null;
  actorUserId?: string | null;
}

export interface WalletHold {
  id: string;
  walletId: string;
  currency: string;
  amountMinor: number;
  status: string;
  reason: string;
  idempotencyKey: string | null;
  ledgerTransactionId: string | null;
  expiresAt: Date | null;
  releasedAt: Date | null;
  capturedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReconcileDiscrepancy {
  walletId: string;
  expectedMinor: number;
  actualMinor: number;
  deltaMinor: number;
}

export interface ReconcileResult {
  currency: string;
  walletsChecked: number;
  transactionsChecked: number;
  discrepancies: ReconcileDiscrepancy[];
  balanced: boolean;
}

export type RiskDecisionValue = "allow" | "challenge" | "hold" | "block";

export interface RiskRuleHit {
  ruleCode: string;
  scoreContribution: number;
  decision?: string;
}

export interface RiskEvaluationRequest {
  /** e.g. transfer | topup | withdrawal | checkout | refund | login | dispute */
  action: string;
  actorUserId?: string | null;
  walletId?: string | null;
  counterpartyUserId?: string | null;
  currency: string;
  amountMinor: number;
  ipAddress?: string | null;
  userAgent?: string | null;
  meta?: Readonly<Record<string, unknown>>;
}

export interface RiskEvaluation {
  decision: RiskDecisionValue;
  score: number;
  ruleHits: readonly RiskRuleHit[];
  reason?: string;
}

export interface AuditEntryInput {
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  currency?: string | null;
  amountMinor?: number | null;
  meta?: Readonly<Record<string, unknown>>;
}
