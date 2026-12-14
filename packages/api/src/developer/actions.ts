import { ORPCError } from "@orpc/server";

function notImplemented(): never {
  throw new ORPCError("NOT_IMPLEMENTED", {
    message: "Wave 1: implemented by the owning agent (see docs/trustpay/ARCHITECTURE.md)",
  });
}

export function createDeveloperActions() {
  return {
    listApiKeys: async () => notImplemented(),
    createApiKey: async () => notImplemented(),
    revokeApiKey: async () => notImplemented(),
    rotateApiKey: async () => notImplemented(),
    listWebhooks: async () => notImplemented(),
    createWebhook: async () => notImplemented(),
    updateWebhook: async () => notImplemented(),
    deleteWebhook: async () => notImplemented(),
    listWebhookDeliveries: async () => notImplemented(),
    retryWebhookDelivery: async () => notImplemented(),
  };
}

export function createStatementsActions() {
  return {
    listStatements: async () => notImplemented(),
    getStatement: async () => notImplemented(),
    exportStatement: async () => notImplemented(),
  };
}
