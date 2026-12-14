import "server-only";

import { createLedgerService } from "../../ledger/index";
import { allowAllRiskPort } from "../../ledger/adapters/allow-all-risk";

/**
 * Minimal composition wiring (A01). The ledger is exposed here for the
 * integrator; A03 wires it into the RequestApplication facade when the
 * first real wallet procedures land.
 */
export function createLedgerServiceForRequest() {
  return createLedgerService();
}

export function createRiskPortForRequest() {
  // A08 replaces the allow-all stub with the real risk evaluator.
  return allowAllRiskPort;
}
