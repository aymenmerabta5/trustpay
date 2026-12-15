import { implement } from "@orpc/server";
import { createRiskControlActions } from "./actions";
import { riskControlContract } from "./contract";
import type { RiskTransportContext } from "../context";

/**
 * Mission Control procedures (`payments.risk.control.*`), mounted under the
 * existing `riskContract`. Every contract key is implemented here.
 */
export function createRiskControlProcedures<TContext extends RiskTransportContext>() {
  const implementer = implement<typeof riskControlContract, TContext>(riskControlContract);
  const actions = createRiskControlActions<TContext>();
  return {
    getState: implementer.getState.handler(actions.getState),
    updateState: implementer.updateState.handler(actions.updateState),
    listEvents: implementer.listEvents.handler(actions.listEvents),
    listRuns: implementer.listRuns.handler(actions.listRuns),
    getRun: implementer.getRun.handler(actions.getRun),
    cancelRun: implementer.cancelRun.handler(actions.cancelRun),
    requestTier2: implementer.requestTier2.handler(actions.requestTier2),
    startTier3Sweep: implementer.startTier3Sweep.handler(actions.startTier3Sweep),
    listApprovals: implementer.listApprovals.handler(actions.listApprovals),
    approveAction: implementer.approveAction.handler(actions.approveAction),
    denyAction: implementer.denyAction.handler(actions.denyAction),
    revokeAction: implementer.revokeAction.handler(actions.revokeAction),
    listNextActions: implementer.listNextActions.handler(actions.listNextActions),
  };
}

export type RiskControlProcedures<TContext extends RiskTransportContext> = ReturnType<
  typeof createRiskControlProcedures<TContext>
>;
