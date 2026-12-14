import "server-only";

import type { DisputeReasonCode, DisputeResolution } from "./pure";

export type { DisputeReasonCode, DisputeResolution };

export interface DisputeActor {
  userId: string;
  role?: string | null;
}

export interface DisputeRecord {
  id: string;
  transferId: string | null;
  checkoutSessionId: string | null;
  invoiceId: string | null;
  merchantId: string | null;
  openedByUserId: string;
  againstUserId: string | null;
  currency: string;
  amountMinor: number;
  reasonCode: string;
  status: string;
  resolution: string | null;
  resolutionNote: string | null;
  ledgerTransactionId: string | null;
  dueAt: Date | null;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DisputeEventRecord {
  id: string;
  disputeId: string;
  actorUserId: string | null;
  actorKind: string;
  eventType: string;
  body: string;
  evidenceUrl: string | null;
  createdAt: Date;
}

export interface OpenDisputeInput {
  transferId?: string;
  checkoutSessionId?: string;
  invoiceId?: string;
  amountMinor: number;
  currency: string;
  reasonCode: DisputeReasonCode;
  /** Optional client hint; must match the payment's counterparty when set. */
  againstUserId?: string;
  details?: string;
  idempotencyKey?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface ResolveDisputeInput {
  resolution: DisputeResolution;
  resolutionNote?: string;
  /** Buyer share in minor units; required for `split`, ignored otherwise. */
  amountMinor?: number;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface DisputePage {
  items: DisputeRecord[];
  nextCursor: string | null;
}

export interface DisputeEventPage {
  items: DisputeEventRecord[];
  nextCursor: string | null;
}
