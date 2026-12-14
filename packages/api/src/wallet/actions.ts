import { ORPCError } from "@orpc/server";

function notImplemented(): never {
  throw new ORPCError("NOT_IMPLEMENTED", {
    message: "Wave 1: implemented by the owning agent (see docs/trustpay/ARCHITECTURE.md)",
  });
}

export function createWalletActions() {
  return {
    getSummary: async () => notImplemented(),
    listBalances: async () => notImplemented(),
    listBankAccounts: async () => notImplemented(),
    addBankAccount: async () => notImplemented(),
    removeBankAccount: async () => notImplemented(),
    createTopup: async () => notImplemented(),
    listTopups: async () => notImplemented(),
    getTopup: async () => notImplemented(),
    createWithdrawal: async () => notImplemented(),
    listWithdrawals: async () => notImplemented(),
    getWithdrawal: async () => notImplemented(),
    listHistory: async () => notImplemented(),
  };
}
