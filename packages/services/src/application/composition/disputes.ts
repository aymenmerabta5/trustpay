import "server-only";

import { createLedgerService } from "../../ledger/index";
import { createDisputesService } from "../../disputes/service";
import type { DisputeLedgerPort } from "../../disputes/ports";
import { createDrizzleDisputeDirectory, createDisputeNotifier } from "../../disputes/adapters";
import { createRiskPortForRequest } from "./ledger";

/**
 * Disputes service for one request (A09): real ledger + audit (the ledger
 * service doubles as the audit port), the shared real risk port (A08),
 * the Drizzle wallet/merchant directory, and the existing notifications
 * service as best-effort notifier.
 */
export function createDisputesServiceForRequest() {
  const ledger = createLedgerService();
  return createDisputesService({
    ledger: ledger as unknown as DisputeLedgerPort,
    risk: createRiskPortForRequest(),
    audit: ledger,
    directory: createDrizzleDisputeDirectory(),
    notifier: createDisputeNotifier(),
  });
}
