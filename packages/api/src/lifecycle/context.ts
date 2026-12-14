import type { PaymentsActor, RiskActor } from "@repo/services/ledger";

export interface LifecycleTransportContext {
  paymentsActor?: PaymentsActor | null;
  riskActor?: RiskActor | null;
}
