import "server-only";

import type { WalletBalance } from "../ledger/contracts";
import type { AuditPort, LedgerPort, RiskPort } from "../ledger/ports";
import type {
  AddBankAccountInput,
  BankAccountRecord,
  CreateTopupInput,
  CreateWithdrawalInput,
  HistoryEntryRecord,
  ListHistoryInput,
  Page,
  PageInput,
  TopupRecord,
  TransactionDetail,
  WalletActor,
  WalletActivity,
  WalletBalanceRecord,
  WalletHoldRecord,
  WalletSummary,
  WithdrawalRecord,
} from "./contracts";

/** Ledger surface the wallet service needs (the A01 ledger service). */
export interface WalletLedgerPort extends LedgerPort, AuditPort {
  getBalanceByOwnerCurrency(
    userId: string,
    currency: string,
    kind?: string,
  ): Promise<WalletBalance | null>;
}

export interface WalletPort {
  getSummary(actor: WalletActor): Promise<WalletSummary>;
  listBalances(
    actor: WalletActor,
    input?: { currency?: string },
  ): Promise<{ items: WalletBalanceRecord[] }>;
  listHolds(
    actor: WalletActor,
    input?: PageInput & { currency?: string; status?: string },
  ): Promise<Page<WalletHoldRecord>>;
  listBankAccounts(actor: WalletActor, input?: PageInput): Promise<Page<BankAccountRecord>>;
  addBankAccount(actor: WalletActor, input: AddBankAccountInput): Promise<BankAccountRecord>;
  removeBankAccount(
    actor: WalletActor,
    input: { bankAccountId: string },
  ): Promise<{ removed: boolean }>;
  createTopup(actor: WalletActor, input: CreateTopupInput): Promise<TopupRecord>;
  listTopups(
    actor: WalletActor,
    input?: PageInput & { currency?: string; status?: string },
  ): Promise<Page<TopupRecord>>;
  getTopup(actor: WalletActor, input: { topupId: string }): Promise<TopupRecord>;
  createWithdrawal(actor: WalletActor, input: CreateWithdrawalInput): Promise<WithdrawalRecord>;
  listWithdrawals(
    actor: WalletActor,
    input?: PageInput & { currency?: string; status?: string },
  ): Promise<Page<WithdrawalRecord>>;
  getWithdrawal(actor: WalletActor, input: { withdrawalId: string }): Promise<WithdrawalRecord>;
  listHistory(actor: WalletActor, input?: ListHistoryInput): Promise<Page<HistoryEntryRecord>>;
  /** Daily credit/debit totals for the caller's wallets (dashboard chart). */
  getActivity(
    actor: WalletActor,
    input?: { days?: number; currency?: string },
  ): Promise<WalletActivity>;
  getTransaction(actor: WalletActor, input: { transactionId: string }): Promise<TransactionDetail>;
}

export type { AuditPort, RiskPort };
