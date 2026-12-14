import "server-only";

import {
  createDrizzleLifecycleDirectory,
  createLifecycleNotifier,
  createLifecycleService,
  type LifecycleService,
} from "../../lifecycle/index";
import { createLedgerService } from "../../ledger/index";
import { createRiskPortForRequest } from "./ledger";

/**
 * Lifecycle service for one request (A07): ledger + real risk port + audit
 * + notifications wired from the same composition. The ledger service
 * doubles as the audit port (it appends to `audit_logs`).
 */
export function createLifecycleServiceForRequest(): LifecycleService {
  const ledger = createLedgerService();
  return createLifecycleService({
    ledger: ledger as never,
    risk: createRiskPortForRequest(),
    audit: ledger,
    directory: createDrizzleLifecycleDirectory(),
    notifier: createLifecycleNotifier(),
  });
}
