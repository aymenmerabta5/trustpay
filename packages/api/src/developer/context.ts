import type { PaymentsActor, RiskActor } from "@repo/services/ledger";

export interface DeveloperTransportContext {
  paymentsActor?: PaymentsActor | null;
  riskActor?: RiskActor | null;
}
