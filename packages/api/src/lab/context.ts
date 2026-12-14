import type { PaymentsActor, RiskActor } from "@repo/services/ledger";

export interface LabTransportContext {
  paymentsActor?: PaymentsActor | null;
  riskActor?: RiskActor | null;
}
