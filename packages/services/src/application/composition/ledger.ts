import "server-only";

import { createLedgerService } from "../../ledger/index";
import { createRiskPort } from "../../risk/index";

/**
 * Minimal composition wiring (A01). The ledger is exposed here for the
 * integrator; A03 wires it into the RequestApplication facade when the
 * first real wallet procedures land.
 */
export function createLedgerServiceForRequest() {
  return createLedgerService();
}

export function createRiskPortForRequest() {
  // A08: real `risk_rules`-backed evaluator (allow-all stub no longer wired;
  // `allowAllRiskPort` remains exported from @repo/services/ledger for tests).
  const { evaluate } = createRiskPort();
  return { evaluate };
}
