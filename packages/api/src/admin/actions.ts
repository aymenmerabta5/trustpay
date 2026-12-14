import { ORPCError } from "@orpc/server";

function notImplemented(): never {
  throw new ORPCError("NOT_IMPLEMENTED", {
    message: "Wave 1: implemented by the owning agent (see docs/trustpay/ARCHITECTURE.md)",
  });
}

export function createPaymentsAdminActions() {
  return {
    getMetrics: async () => notImplemented(),
    listAuditLogs: async () => notImplemented(),
    freezeWallet: async () => notImplemented(),
    unfreezeWallet: async () => notImplemented(),
    listUsersRisk: async () => notImplemented(),
  };
}
