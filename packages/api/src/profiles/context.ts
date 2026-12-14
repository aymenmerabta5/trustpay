import type { PaymentsActor, RiskActor } from "@repo/services/ledger";

export interface ProfilesTransportContext {
  paymentsActor?: PaymentsActor | null;
  riskActor?: RiskActor | null;
}
