import "server-only";

import { createCheckoutService } from "../../checkout/index";

/**
 * Checkout service for one request (A05): real ledger + real risk port
 * (`createRiskPortForRequest`) + audit/notifications/developer events,
 * wired inside the checkout service factory defaults.
 */
export function createCheckoutServiceForRequest() {
  return createCheckoutService();
}
