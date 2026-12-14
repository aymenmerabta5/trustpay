import "server-only";

import { createLedgerService } from "../../ledger/index";
import type { LabLedgerPort } from "../../lab/index";
import { createWalletService } from "../../wallet/index";
import { createTransfersServiceForRequest } from "../../transfers/index";
import { createLabService } from "../../lab/index";
import { createRiskPortForRequest } from "./ledger";

/**
 * Attack-lab service for one request (A10): real ledger + A08 risk port,
 * real A03 wallet service, real A04 transfers service, and the lab's
 * standalone refund/dispute adapters (Wave 3 re-verifies those two
 * against A07/A09 — see packages/services/src/lab/adapters.ts).
 */
export function createLabServiceForRequest() {
  const ledger = createLedgerService();
  const risk = createRiskPortForRequest();
  return createLabService({
    ledger: ledger as unknown as LabLedgerPort,
    risk,
    audit: ledger,
    wallet: createWalletService({ ledger, risk, audit: ledger }),
    transfers: createTransfersServiceForRequest(),
  });
}
