import { ORPCError } from "@orpc/server";

function notImplemented(): never {
  throw new ORPCError("NOT_IMPLEMENTED", {
    message: "Wave 1: implemented by the owning agent (see docs/trustpay/ARCHITECTURE.md)",
  });
}

export function createTransfersActions() {
  return {
    sendTransfer: async () => notImplemented(),
    getTransfer: async () => notImplemented(),
    listTransfers: async () => notImplemented(),
    cancelTransfer: async () => notImplemented(),
  };
}

export function createRequestsActions() {
  return {
    createPaymentRequest: async () => notImplemented(),
    listPaymentRequests: async () => notImplemented(),
    getPaymentRequest: async () => notImplemented(),
    payPaymentRequest: async () => notImplemented(),
    declinePaymentRequest: async () => notImplemented(),
    cancelPaymentRequest: async () => notImplemented(),
  };
}
