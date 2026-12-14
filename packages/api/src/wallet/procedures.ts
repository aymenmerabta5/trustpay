import { implement } from "@orpc/server";
import { createWalletActions } from "./actions";
import { walletContract } from "./contract";
import type { WalletTransportContext } from "./context";

export function createWalletProcedures<TContext extends WalletTransportContext>() {
  const implementer = implement<typeof walletContract, TContext>(walletContract);
  const actions = createWalletActions();
  return {
    getSummary: implementer.getSummary.handler(actions.getSummary),
    listBalances: implementer.listBalances.handler(actions.listBalances),
    listBankAccounts: implementer.listBankAccounts.handler(actions.listBankAccounts),
    addBankAccount: implementer.addBankAccount.handler(actions.addBankAccount),
    removeBankAccount: implementer.removeBankAccount.handler(actions.removeBankAccount),
    createTopup: implementer.createTopup.handler(actions.createTopup),
    listTopups: implementer.listTopups.handler(actions.listTopups),
    getTopup: implementer.getTopup.handler(actions.getTopup),
    createWithdrawal: implementer.createWithdrawal.handler(actions.createWithdrawal),
    listWithdrawals: implementer.listWithdrawals.handler(actions.listWithdrawals),
    getWithdrawal: implementer.getWithdrawal.handler(actions.getWithdrawal),
    listHistory: implementer.listHistory.handler(actions.listHistory),
    listHolds: implementer.listHolds.handler(actions.listHolds),
    getTransaction: implementer.getTransaction.handler(actions.getTransaction),
    getActivity: implementer.getActivity.handler(actions.getActivity),
  };
}

export type WalletProcedures<TContext extends WalletTransportContext> = ReturnType<
  typeof createWalletProcedures<TContext>
>;
