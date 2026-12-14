import type { PaymentsActor, RiskActor } from "@repo/services/ledger";

export interface TransfersTransportContext {
  paymentsActor?: PaymentsActor | null;
  riskActor?: RiskActor | null;
}
