import type { PaymentsActor, RiskActor } from "@repo/services/ledger";

export interface MerchantTransportContext {
  paymentsActor?: PaymentsActor | null;
  riskActor?: RiskActor | null;
}
