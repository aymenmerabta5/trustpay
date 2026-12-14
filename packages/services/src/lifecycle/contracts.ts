import "server-only";

import type { RecurringInterval } from "./pure";

export interface LifecycleActor {
  userId: string;
  role?: string | null;
}

export interface RefundRecord {
  id: string;
  transferId: string | null;
  checkoutSessionId: string | null;
  invoiceId: string | null;
  merchantId: string | null;
  requesterUserId: string;
  currency: string;
  amountMinor: number;
  feeReversalMinor: number;
  status: string;
  reason: string | null;
  ledgerTransactionId: string | null;
  createdAt: Date;
  completedAt: Date | null;
}

export interface RequestRefundInput {
  transferId?: string;
  checkoutSessionId?: string;
  invoiceId?: string;
  amountMinor: number;
  currency: string;
  reason?: string;
  idempotencyKey: string;
}

export interface ApproveRefundInput {
  refundId: string;
  /** Explicit fee returned to the buyer; defaults to the pro-rata share. */
  feeReversalMinor?: number;
}

export interface RejectRefundInput {
  refundId: string;
  reason?: string;
}

export interface RecurringRunRecord {
  /** Transfer row id created for the run (null when no row was created). */
  id: string | null;
  transferId: string | null;
  recurringId: string;
  scheduledFor: string;
  status: string;
  amountMinor: number;
  feeMinor: number;
  netMinor: number;
  ledgerTransactionId: string | null;
  reason: string | null;
  at: string;
}

export interface RecurringRecord {
  id: string;
  payerUserId: string;
  merchantId: string;
  productId: string | null;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  interval: string;
  status: string;
  nextRunAt: Date | null;
  lastRunAt: Date | null;
  endAt: Date | null;
  createdAt: Date;
  runs?: RecurringRunRecord[];
}

export interface CreateRecurringInput {
  merchantId: string;
  productId?: string;
  amountMinor: number;
  currency: string;
  interval: RecurringInterval;
  startAt?: Date;
  endAt?: Date;
  idempotencyKey: string;
}

export interface RecurringRunResult {
  recurring: RecurringRecord;
  run: RecurringRunRecord | null;
  replayed: boolean;
  skipped: boolean;
}

export interface EscrowSweepResult {
  scanned: number;
  released: number;
  alreadyCaptured: number;
  skippedDisputed: number;
  skipped: number;
}

export interface DueRecurringResult {
  processed: number;
  completed: number;
  failed: number;
  skipped: number;
}
