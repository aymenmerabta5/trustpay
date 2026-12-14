import "server-only";

export interface TransferActor {
  userId: string;
  role?: string | null;
}

export interface TransferRecord {
  id: string;
  senderUserId: string;
  recipientUserId: string;
  recipientIdentifier: string | null;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  netMinor: number;
  status: string;
  note: string | null;
  idempotencyKey: string;
  ledgerTransactionId: string | null;
  riskDecision: string | null;
  createdAt: Date;
  completedAt: Date | null;
}

/**
 * Result of a send attempt. `challengeRequired` is true when the risk
 * decision was `challenge` and no money moved yet (the transfer row is
 * `pending`); the sender resumes by re-sending with the same idempotency
 * key and `stepUpCompleted`. `holdId` is set when funds are frozen in a
 * wallet hold (risk `hold` decision or escrow-hold send).
 */
export interface SendTransferResult extends TransferRecord {
  challengeRequired?: boolean;
  holdId?: string | null;
}

export interface SendTransferInput {
  recipientIdentifier: string;
  amountMinor: number;
  currency: string;
  /** Defaults to `currency` (same-currency, zero fee). */
  recipientCurrency?: string;
  note?: string;
  idempotencyKey: string;
  /** Escrow-hold send: funds are held until the recipient confirms. */
  escrowHold?: boolean;
  /** True when the caller completed the step-up (OTP) challenge. */
  stepUpCompleted?: boolean;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface PaymentRequestRecord {
  id: string;
  requesterUserId: string;
  payerUserId: string | null;
  payerIdentifier: string | null;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  note: string | null;
  status: string;
  expiresAt: Date | null;
  paidTransferId: string | null;
  createdAt: Date;
  /**
   * Shareable link token. The frozen schema has no token column, so the
   * request id itself is the token carried by `/request/[token]`.
   */
  token: string;
}

export interface CreatePaymentRequestInput {
  payerIdentifier?: string;
  amountMinor: number;
  currency: string;
  note?: string;
  expiresAt?: Date;
  idempotencyKey?: string;
}

export interface PayPaymentRequestInput {
  requestId: string;
  idempotencyKey: string;
  stepUpCompleted?: boolean;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface PayPaymentRequestResult {
  request: PaymentRequestRecord;
  transferId: string;
}
