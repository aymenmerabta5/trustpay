import { describe, expect, it, mock } from "bun:test";
import { riskControlContract } from "../src/risk/control/contract";

// The procedures factory normally builds the control service over the
// Postgres ledger. This test only asserts the transport wiring (one handler per
// contract key), so the composition is mocked: no database, harness or LLM is
// touched and the test needs no application environment.
mock.module("../src/composition/risk-agents", () => ({
  createRiskControlServiceForRequest: () => ({}),
}));

const { createRiskControlProcedures } = await import("../src/risk/control/procedures");

const contractKeys = Object.keys(riskControlContract).sort();

describe("risk control procedures", () => {
  it("implements every riskControlContract procedure", () => {
    const procedures = createRiskControlProcedures();
    expect(Object.keys(procedures).sort()).toEqual(contractKeys);
  });

  it("exposes an oRPC procedure object for every contract key", () => {
    const procedures = createRiskControlProcedures() as Record<string, unknown>;
    for (const key of contractKeys) {
      expect(procedures[key]).toBeDefined();
      expect(typeof procedures[key]).toBe("object");
    }
  });
});
