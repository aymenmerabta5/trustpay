import type { PaymentsActor, RiskActor } from "@repo/services/ledger";

/**
 * Transport context for safety procedures. Structurally identical to the
 * profiles context so the safety procedures can be mounted under
 * `payments.profiles.safety` without a second context factory.
 */
export interface SafetyTransportContext {
  paymentsActor?: PaymentsActor | null;
  riskActor?: RiskActor | null;
  user?: {
    id: string;
    role?: string | null;
    banned?: boolean | null;
  } | null;
  sessionId?: string;
}
