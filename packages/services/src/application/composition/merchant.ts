import "server-only";

import {
  createDrizzleMerchantDirectory,
  createMerchantNotifier,
  createMerchantPaymentEventPublisher,
  createMerchantService,
  type MerchantLedgerPort,
} from "../../merchant/index";
import { createLedgerServiceForRequest, createRiskPortForRequest } from "./ledger";

/**
 * Merchant service for one request (A06): ledger + real risk port + audit
 * wired from the shared composition, with the Drizzle merchant directory,
 * notifications, and the A11 developer payment-event fan-out.
 */
export function createMerchantServiceForRequest() {
  const ledger = createLedgerServiceForRequest() as unknown as MerchantLedgerPort;
  return createMerchantService({
    ledger,
    risk: createRiskPortForRequest(),
    audit: ledger,
    directory: createDrizzleMerchantDirectory(),
    notifier: createMerchantNotifier(),
    events: createMerchantPaymentEventPublisher(),
  });
}
