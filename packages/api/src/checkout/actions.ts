import { ORPCError } from "@orpc/server";

function notImplemented(): never {
  throw new ORPCError("NOT_IMPLEMENTED", {
    message: "Wave 1: implemented by the owning agent (see docs/trustpay/ARCHITECTURE.md)",
  });
}

export function createCheckoutActions() {
  return {
    createCheckoutSession: async () => notImplemented(),
    getCheckoutSession: async () => notImplemented(),
    payCheckoutSession: async () => notImplemented(),
    cancelCheckoutSession: async () => notImplemented(),
    listCheckoutSessions: async () => notImplemented(),
  };
}

export function createLinksActions() {
  return {
    createPaymentLink: async () => notImplemented(),
    listPaymentLinks: async () => notImplemented(),
    getPaymentLink: async () => notImplemented(),
    updatePaymentLink: async () => notImplemented(),
    deactivatePaymentLink: async () => notImplemented(),
  };
}
