import "server-only";

export interface WalletActor {
  userId: string;
}

export interface WalletBalanceRecord {
  walletId: string;
  currency: string;
  balanceMinor: number;
  heldMinor: number;
  availableMinor: number;
  status: string;
}

export interface WalletSummary {
  wallets: WalletBalanceRecord[];
  totalHeldMinorByCurrency: { currency: string; heldMinor: number }[];
}

export interface BankAccountRecord {
  id: string;
  label: string;
  accountNumberMasked: string;
  currency: string;
  status: string;
  isDefault: boolean;
  createdAt: Date;
}

export interface TopupRecord {
  id: string;
  walletId: string | null;
  bankAccountId: string | null;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  /** Ledger transaction id once completed (stored as providerRef). */
  ledgerTransactionId: string | null;
  status: string;
  idempotencyKey: string;
  createdAt: Date;
  completedAt: Date | null;
}

export interface WithdrawalRecord {
  id: string;
  walletId: string | null;
  bankAccountId: string | null;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  netMinor: number;
  ledgerTransactionId: string | null;
  status: string;
  idempotencyKey: string;
  createdAt: Date;
  completedAt: Date | null;
}

export interface WalletHoldRecord {
  id: string;
  walletId: string;
  currency: string;
  amountMinor: number;
  status: string;
  reason: string;
  expiresAt: Date | null;
  releasedAt: Date | null;
  capturedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface HistoryEntryRecord {
  id: string;
  transactionId: string;
  walletId: string;
  /** Ledger entry kind (credit/debit/...). */
  entryKind: string;
  /** Owning ledger transaction kind (topup/withdrawal/transfer/...). */
  transactionKind: string;
  currency: string;
  amountMinor: number;
  balanceAfterMinor: number;
  createdAt: Date;
}

export interface TransactionEntryRecord {
  id: string;
  walletId: string;
  currency: string;
  amountMinor: number;
  entryKind: string;
  balanceAfterMinor: number;
  isOwn: boolean;
}

export interface TransactionDetail {
  transactionId: string;
  kind: string;
  currency: string;
  createdAt: Date;
  referenceType: string | null;
  referenceId: string | null;
  actorUserId: string | null;
  /** Sum of this caller's ledger entries in the transaction. */
  ownAmountMinor: number;
  entries: TransactionEntryRecord[];
}

export interface WalletActivityBucket {
  /** UTC calendar day, `YYYY-MM-DD`. */
  date: string;
  inflowMinor: number;
  outflowMinor: number;
  entries: number;
}

export interface WalletActivityKind {
  kind: string;
  inflowMinor: number;
  outflowMinor: number;
  count: number;
}

export interface WalletActivity {
  days: number;
  currency: string | null;
  buckets: WalletActivityBucket[];
  byKind: WalletActivityKind[];
  totalInflowMinor: number;
  totalOutflowMinor: number;
  entryCount: number;
}

export interface PageInput {
  limit?: number;
  cursor?: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface AddBankAccountInput {
  label: string;
  accountNumberMasked: string;
  currency: string;
  isDefault?: boolean;
}

export interface CreateTopupInput {
  amountMinor: number;
  currency: string;
  bankAccountId?: string;
  idempotencyKey: string;
}

export interface CreateWithdrawalInput {
  amountMinor: number;
  currency: string;
  bankAccountId?: string;
  idempotencyKey: string;
}

export interface ListHistoryInput extends PageInput {
  walletId?: string;
  currency?: string;
  /** Ledger transaction kind filter (topup, withdrawal, transfer, ...). */
  kind?: string;
  /** Only "completed"/"posted" match; ledger postings are final. */
  status?: string;
  from?: Date | string;
  to?: Date | string;
}
