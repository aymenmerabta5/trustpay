import type { PaymentsActor, RiskActor } from "@repo/services/ledger";

export interface AdminTransportContext {
  paymentsActor?: PaymentsActor | null;
  riskActor?: RiskActor | null;
}
