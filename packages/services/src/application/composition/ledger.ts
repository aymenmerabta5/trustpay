import "server-only";

import { createLedgerService } from "../../ledger/index";
import { allowAllRiskPort } from "../../ledger/adapters/allow-all-risk";
import { createWalletService } from "../../wallet/index";

/**
 * Minimal composition wiring (A01). The ledger is exposed here for the
 * integrator; A03 wires it into the wallet request path (see
 * `createWalletServiceForRequest` below, consumed by the wallet API
 * namespace).
 */
export function createLedgerServiceForRequest() {
  return createLedgerService();
}

export function createRiskPortForRequest() {
  // A08 replaces the allow-all stub with the real risk evaluator.
  return allowAllRiskPort;
}

/**
 * Wallet service for one request (A03): ledger + risk + audit ports wired
 * from the same composition. The ledger service doubles as the audit port
 * (it appends to `audit_logs`).
 */
export function createWalletServiceForRequest() {
  const ledger = createLedgerService();
  return createWalletService({ ledger, risk: allowAllRiskPort, audit: ledger });
}
