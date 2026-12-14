import "server-only";

export { createWalletService } from "./service";
export type { WalletService, WalletServiceDependencies } from "./service";
export { WalletError, WALLET_ERROR_CODES, isWalletError } from "./errors";
export type { WalletErrorCode } from "./errors";
export type {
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
  TransactionEntryRecord,
  WalletActor,
  WalletActivity,
  WalletActivityBucket,
  WalletActivityKind,
  WalletBalanceRecord,
  WalletHoldRecord,
  WalletSummary,
  WithdrawalRecord,
} from "./contracts";
export type { WalletLedgerPort, WalletPort } from "./ports";
