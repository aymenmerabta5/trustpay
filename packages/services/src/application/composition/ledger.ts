import "server-only";

import { createLedgerService } from "../../ledger/index";
import { createWalletService } from "../../wallet/index";
import { createRiskPort } from "../../risk/index";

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
  // A08: real `risk_rules`-backed evaluator (allow-all stub no longer wired;
  // `allowAllRiskPort` remains exported from @repo/services/ledger for tests).
  const { evaluate } = createRiskPort();
  return { evaluate };
}

/**
 * Wallet service for one request (A03): ledger + risk + audit ports wired
 * from the same composition. The ledger service doubles as the audit port
 * (it appends to `audit_logs`).
 */
export function createWalletServiceForRequest() {
  const ledger = createLedgerService();
  // Integrator wiring (A03+A08 merge): real risk port, not the allow-all stub.
  return createWalletService({ ledger, risk: createRiskPortForRequest(), audit: ledger });
}
