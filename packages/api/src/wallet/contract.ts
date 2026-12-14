import { oc } from "@orpc/contract";
import {
  getSummaryInputSchema,
  getSummaryOutputSchema,
  listBalancesInputSchema,
  listBalancesOutputSchema,
  listBankAccountsInputSchema,
  listBankAccountsOutputSchema,
  addBankAccountInputSchema,
  addBankAccountOutputSchema,
  removeBankAccountInputSchema,
  removeBankAccountOutputSchema,
  createTopupInputSchema,
  createTopupOutputSchema,
  listTopupsInputSchema,
  listTopupsOutputSchema,
  getTopupInputSchema,
  getTopupOutputSchema,
  createWithdrawalInputSchema,
  createWithdrawalOutputSchema,
  listWithdrawalsInputSchema,
  listWithdrawalsOutputSchema,
  getWithdrawalInputSchema,
  getWithdrawalOutputSchema,
  listHistoryInputSchema,
  listHistoryOutputSchema,
  listHoldsInputSchema,
  listHoldsOutputSchema,
  getTransactionInputSchema,
  getTransactionOutputSchema,
  getActivityInputSchema,
  getActivityOutputSchema,
} from "./schemas";

const walletContractErrors = {
  UNAUTHORIZED: { message: "Authentication is required" },
  FORBIDDEN: { message: "The operation is not permitted" },
  NOT_FOUND: { message: "The resource was not found" },
  BAD_REQUEST: { message: "The request is invalid" },
  CONFLICT: { message: "The request conflicts with current state" },
  NOT_IMPLEMENTED: { message: "Reserved for Wave 1 implementation" },
  INTERNAL_SERVER_ERROR: { message: "The operation could not be committed" },
} as const;

export const walletContract = {
  getSummary: oc
    .route({ method: "GET", path: "/payments/wallet/summary" })
    .errors(walletContractErrors)
    .input(getSummaryInputSchema)
    .output(getSummaryOutputSchema),
  listBalances: oc
    .route({ method: "GET", path: "/payments/wallet/balances" })
    .errors(walletContractErrors)
    .input(listBalancesInputSchema)
    .output(listBalancesOutputSchema),
  listBankAccounts: oc
    .route({ method: "GET", path: "/payments/wallet/bank-accounts" })
    .errors(walletContractErrors)
    .input(listBankAccountsInputSchema)
    .output(listBankAccountsOutputSchema),
  addBankAccount: oc
    .route({ method: "POST", path: "/payments/wallet/bank-accounts" })
    .errors(walletContractErrors)
    .input(addBankAccountInputSchema)
    .output(addBankAccountOutputSchema),
  removeBankAccount: oc
    .route({ method: "POST", path: "/payments/wallet/bank-accounts/{bankAccountId}/remove" })
    .errors(walletContractErrors)
    .input(removeBankAccountInputSchema)
    .output(removeBankAccountOutputSchema),
  createTopup: oc
    .route({ method: "POST", path: "/payments/wallet/topups" })
    .errors(walletContractErrors)
    .input(createTopupInputSchema)
    .output(createTopupOutputSchema),
  listTopups: oc
    .route({ method: "GET", path: "/payments/wallet/topups" })
    .errors(walletContractErrors)
    .input(listTopupsInputSchema)
    .output(listTopupsOutputSchema),
  getTopup: oc
    .route({ method: "GET", path: "/payments/wallet/topups/{topupId}" })
    .errors(walletContractErrors)
    .input(getTopupInputSchema)
    .output(getTopupOutputSchema),
  createWithdrawal: oc
    .route({ method: "POST", path: "/payments/wallet/withdrawals" })
    .errors(walletContractErrors)
    .input(createWithdrawalInputSchema)
    .output(createWithdrawalOutputSchema),
  listWithdrawals: oc
    .route({ method: "GET", path: "/payments/wallet/withdrawals" })
    .errors(walletContractErrors)
    .input(listWithdrawalsInputSchema)
    .output(listWithdrawalsOutputSchema),
  getWithdrawal: oc
    .route({ method: "GET", path: "/payments/wallet/withdrawals/{withdrawalId}" })
    .errors(walletContractErrors)
    .input(getWithdrawalInputSchema)
    .output(getWithdrawalOutputSchema),
  listHistory: oc
    .route({ method: "GET", path: "/payments/wallet/history" })
    .errors(walletContractErrors)
    .input(listHistoryInputSchema)
    .output(listHistoryOutputSchema),
  /** Additive (A03): active/released/captured holds on the caller's wallets. */
  listHolds: oc
    .route({ method: "GET", path: "/payments/wallet/holds" })
    .errors(walletContractErrors)
    .input(listHoldsInputSchema)
    .output(listHoldsOutputSchema),
  /** Additive (A03): one ledger transaction as receipt data (PDF rendering is A11). */
  getTransaction: oc
    .route({ method: "GET", path: "/payments/wallet/history/{transactionId}" })
    .errors(walletContractErrors)
    .input(getTransactionInputSchema)
    .output(getTransactionOutputSchema),
  /** Additive (A12): daily wallet inflow/outflow totals for the dashboard. */
  getActivity: oc
    .route({ method: "GET", path: "/payments/wallet/activity" })
    .errors(walletContractErrors)
    .input(getActivityInputSchema)
    .output(getActivityOutputSchema),
};
