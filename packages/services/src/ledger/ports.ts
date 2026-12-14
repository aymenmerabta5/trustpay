import "server-only";

import type {
  AuditEntryInput,
  CreateHoldInput,
  PostTransactionInput,
  PostedTransaction,
  ReconcileResult,
  RiskEvaluation,
  RiskEvaluationRequest,
  WalletBalance,
  WalletHold,
} from "./contracts";

export interface LedgerPort {
  postTransaction(input: PostTransactionInput): Promise<PostedTransaction>;
  getBalance(walletId: string): Promise<WalletBalance>;
  createHold(input: CreateHoldInput): Promise<WalletHold>;
  releaseHold(holdId: string, actorUserId?: string | null): Promise<WalletHold>;
  reconcile(currency: string): Promise<ReconcileResult>;
}

export interface RiskPort {
  evaluate(request: RiskEvaluationRequest): Promise<RiskEvaluation>;
}

export interface AuditPort {
  record(entry: AuditEntryInput): Promise<{ id: string }>;
}
