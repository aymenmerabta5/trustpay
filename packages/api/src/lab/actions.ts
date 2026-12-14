import { ORPCError } from "@orpc/server";

function notImplemented(): never {
  throw new ORPCError("NOT_IMPLEMENTED", {
    message: "Wave 1: implemented by the owning agent (see docs/trustpay/ARCHITECTURE.md)",
  });
}

export function createLabActions() {
  return {
    listScenarios: async () => notImplemented(),
    resetLab: async () => notImplemented(),
    runScenario: async () => notImplemented(),
    listRuns: async () => notImplemented(),
    getRun: async () => notImplemented(),
    listRunEvents: async () => notImplemented(),
    getDefenses: async () => notImplemented(),
    updateDefenses: async () => notImplemented(),
  };
}
