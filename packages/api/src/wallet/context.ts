import { WalletError } from "@repo/services/wallet";
import type { WalletActor } from "@repo/services/wallet";
import type { PaymentsActor, RiskActor } from "@repo/services/ledger";

export interface WalletTransportContext {
  paymentsActor?: PaymentsActor | null;
  riskActor?: RiskActor | null;
}

/**
 * Object-level authz for wallet procedures: `paymentsActor` is populated
 * null-safely in the root ApiContext (null when banned/anonymous).
 */
export function requireWalletActor(context: WalletTransportContext): WalletActor {
  if (!context.paymentsActor?.userId) {
    throw new WalletError("WALLET_UNAUTHENTICATED", "Authentication is required");
  }
  return { userId: context.paymentsActor.userId };
}
