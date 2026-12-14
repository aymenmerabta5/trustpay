import { ORPCError } from "@orpc/server";

function notImplemented(): never {
  throw new ORPCError("NOT_IMPLEMENTED", {
    message: "Wave 1: implemented by the owning agent (see docs/trustpay/ARCHITECTURE.md)",
  });
}

export function createDisputesActions() {
  return {
    openDispute: async () => notImplemented(),
    listDisputes: async () => notImplemented(),
    getDispute: async () => notImplemented(),
    submitEvidence: async () => notImplemented(),
    addDisputeMessage: async () => notImplemented(),
    escalateDispute: async () => notImplemented(),
    resolveDispute: async () => notImplemented(),
    listDisputeEvents: async () => notImplemented(),
  };
}
