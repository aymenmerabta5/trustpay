import { ORPCError } from "@orpc/server";

function notImplemented(): never {
  throw new ORPCError("NOT_IMPLEMENTED", {
    message: "Wave 1: implemented by the owning agent (see docs/trustpay/ARCHITECTURE.md)",
  });
}

export function createRiskActions() {
  return {
    evaluateRisk: async () => notImplemented(),
    listRules: async () => notImplemented(),
    createRule: async () => notImplemented(),
    updateRule: async () => notImplemented(),
    deleteRule: async () => notImplemented(),
    listRiskEvents: async () => notImplemented(),
    listFraudQueue: async () => notImplemented(),
    reviewRiskEvent: async () => notImplemented(),
  };
}
