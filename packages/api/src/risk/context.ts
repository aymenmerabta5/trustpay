import type { PaymentsActor, RiskActor } from "@repo/services/ledger";

export interface RiskTransportContext {
  paymentsActor?: PaymentsActor | null;
  riskActor?: RiskActor | null;
}
