import type { PaymentsActor, RiskActor } from "@repo/services/ledger";

export interface WalletTransportContext {
  paymentsActor?: PaymentsActor | null;
  riskActor?: RiskActor | null;
}
