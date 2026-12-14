import type { PaymentsActor, RiskActor } from "@repo/services/ledger";

export interface DisputesTransportContext {
  paymentsActor?: PaymentsActor | null;
  riskActor?: RiskActor | null;
}
