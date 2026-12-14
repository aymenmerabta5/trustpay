import { ORPCError } from "@orpc/server";

function notImplemented(): never {
  throw new ORPCError("NOT_IMPLEMENTED", {
    message: "Wave 1: implemented by the owning agent (see docs/trustpay/ARCHITECTURE.md)",
  });
}

export function createRefundsActions() {
  return {
    requestRefund: async () => notImplemented(),
    listRefunds: async () => notImplemented(),
    getRefund: async () => notImplemented(),
    approveRefund: async () => notImplemented(),
    rejectRefund: async () => notImplemented(),
  };
}

export function createRecurringActions() {
  return {
    createRecurring: async () => notImplemented(),
    listRecurring: async () => notImplemented(),
    getRecurring: async () => notImplemented(),
    pauseRecurring: async () => notImplemented(),
    resumeRecurring: async () => notImplemented(),
    cancelRecurring: async () => notImplemented(),
  };
}
