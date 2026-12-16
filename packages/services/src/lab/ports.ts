import "server-only";

import type { AuditPort, LedgerPort, RiskPort, WalletBalance } from "../ledger/index";
import type { CreateTopupInput, TopupRecord, WalletActor } from "../wallet/index";
import type { SendTransferInput, SendTransferResult, TransferActor } from "../transfers/index";
import type { TierShowcaseNotificationDraft } from "./tier-showcase";

/** Ledger surface the lab needs (core port + service extras + audit). */
export interface LabLedgerPort extends LedgerPort, AuditPort {
  getBalanceByOwnerCurrency(
    userId: string,
    currency: string,
    kind?: string,
  ): Promise<WalletBalance | null>;
}

export type LabRiskPort = RiskPort;

export interface LabWalletPort {
  createTopup(actor: WalletActor, input: CreateTopupInput): Promise<TopupRecord>;
}

export interface LabTransfersPort {
  sendTransfer(actor: TransferActor, input: SendTransferInput): Promise<SendTransferResult>;
}

/**
 * Standalone refunds adapter (own folder contract). Wave 2 parallel A07
 * owns the real refunds service; until Wave 3 re-verification this adapter
 * writes `refunds` rows and posts balanced reversal entries itself.
 */
export interface LabRefundsPort {
  recordRefundStep(input: {
    runId: string;
    stepIndex: number;
    requesterUserId: string;
    merchantUserId: string;
    transferId: string | null;
    amountMinor: number;
    currency: string;
    /** Risk decision already taken by the runner (`allow` posts money). */
    decision: string;
    idempotencyKey: string;
  }): Promise<{ refundId: string; posted: boolean; ledgerTransactionId: string | null }>;
}

/**
 * Standalone disputes adapter (own folder contract). Wave 2 parallel A09
 * owns the real disputes service; until Wave 3 re-verification this adapter
 * writes `disputes`/`dispute_events` rows and posts the buyer-win reversal
 * itself. A seller-win resolution posts nothing (the chargeback drain is
 * what the defense prevents).
 */
export interface LabDisputesPort {
  openDispute(input: {
    runId: string;
    stepIndex: number;
    openedByUserId: string;
    againstUserId: string;
    transferId: string | null;
    amountMinor: number;
    currency: string;
    idempotencyKey: string;
  }): Promise<{ disputeId: string }>;
  addEvidence(input: {
    disputeId: string;
    actorUserId: string;
    actorKind: string;
    body: string;
  }): Promise<void>;
  resolveDispute(input: {
    disputeId: string;
    decidedByUserId: string;
    /** `seller_wins` (no posting) or `buyer_wins` (reversal posting). */
    resolution: "seller_wins" | "buyer_wins";
    sellerWalletId: string;
    buyerWalletId: string;
    amountMinor: number;
    currency: string;
    idempotencyKey: string;
  }): Promise<{ posted: boolean; ledgerTransactionId: string | null }>;
}

/** Delivers showcase notifications through the real notifications service. */
export interface LabTierNotifierPort {
  publish(draft: TierShowcaseNotificationDraft): Promise<{ id: string }>;
}
