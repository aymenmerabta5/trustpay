import type { PaymentsActor, RiskActor } from "@repo/services/ledger";

export interface CheckoutTransportContext {
  paymentsActor?: PaymentsActor | null;
  riskActor?: RiskActor | null;
}
