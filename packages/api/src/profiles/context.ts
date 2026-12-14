import type { PaymentsActor, RiskActor } from "@repo/services/ledger";

/**
 * Transport context for profiles procedures. Additive (A02): `user` and
 * `sessionId` mirror `ApiContext` (`packages/api/src/context.ts`, frozen)
 * so actions can apply the same requireUser/requireAdmin checks; both stay
 * optional so unit tests can construct minimal contexts.
 */
export interface ProfilesTransportContext {
  paymentsActor?: PaymentsActor | null;
  riskActor?: RiskActor | null;
  user?: {
    id: string;
    role?: string | null;
    banned?: boolean | null;
  } | null;
  sessionId?: string;
}
