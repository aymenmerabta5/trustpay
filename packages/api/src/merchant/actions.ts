import { ORPCError } from "@orpc/server";

function notImplemented(): never {
  throw new ORPCError("NOT_IMPLEMENTED", {
    message: "Wave 1: implemented by the owning agent (see docs/trustpay/ARCHITECTURE.md)",
  });
}

export function createMerchantActions() {
  return {
    getMyMerchant: async () => notImplemented(),
    createMerchant: async () => notImplemented(),
    updateMerchant: async () => notImplemented(),
    listProducts: async () => notImplemented(),
    createProduct: async () => notImplemented(),
    updateProduct: async () => notImplemented(),
    deactivateProduct: async () => notImplemented(),
    createInvoice: async () => notImplemented(),
    listInvoices: async () => notImplemented(),
    getInvoice: async () => notImplemented(),
    issueInvoice: async () => notImplemented(),
    voidInvoice: async () => notImplemented(),
    payInvoice: async () => notImplemented(),
    requestPayout: async () => notImplemented(),
    listPayouts: async () => notImplemented(),
  };
}
