import { implement } from "@orpc/server";
import { createRiskActions } from "./actions";
import { riskContract } from "./contract";
import type { RiskTransportContext } from "./context";

export function createRiskProcedures<TContext extends RiskTransportContext>() {
  const implementer = implement<typeof riskContract, TContext>(riskContract);
  const actions = createRiskActions<TContext>();
  return {
    evaluateRisk: implementer.evaluateRisk.handler(actions.evaluateRisk),
    listRules: implementer.listRules.handler(actions.listRules),
    createRule: implementer.createRule.handler(actions.createRule),
    updateRule: implementer.updateRule.handler(actions.updateRule),
    deleteRule: implementer.deleteRule.handler(actions.deleteRule),
    listRiskEvents: implementer.listRiskEvents.handler(actions.listRiskEvents),
    listFraudQueue: implementer.listFraudQueue.handler(actions.listFraudQueue),
    reviewRiskEvent: implementer.reviewRiskEvent.handler(actions.reviewRiskEvent),
    getAnalytics: implementer.getAnalytics.handler(actions.getAnalytics),
    // Additive (A08)
    createChallenge: implementer.createChallenge.handler(actions.createChallenge),
    getChallenge: implementer.getChallenge.handler(actions.getChallenge),
    verifyChallenge: implementer.verifyChallenge.handler(actions.verifyChallenge),
    listBlacklist: implementer.listBlacklist.handler(actions.listBlacklist),
    addBlacklistEntry: implementer.addBlacklistEntry.handler(actions.addBlacklistEntry),
    removeBlacklistEntry: implementer.removeBlacklistEntry.handler(actions.removeBlacklistEntry),
    setAccountLocked: implementer.setAccountLocked.handler(actions.setAccountLocked),
    // C1: QR fraud detection, analyst queue and decision log.
    scoreQrPayment: implementer.scoreQrPayment.handler(actions.scoreQrPayment),
    listAnalystQueue: implementer.listAnalystQueue.handler(actions.listAnalystQueue),
    getAnalystQueueItem: implementer.getAnalystQueueItem.handler(actions.getAnalystQueueItem),
    claimAnalystQueueItem: implementer.claimAnalystQueueItem.handler(actions.claimAnalystQueueItem),
    assignAnalystQueueItem: implementer.assignAnalystQueueItem.handler(
      actions.assignAnalystQueueItem,
    ),
    releaseAnalystQueueItem: implementer.releaseAnalystQueueItem.handler(
      actions.releaseAnalystQueueItem,
    ),
    setAnalystDisposition: implementer.setAnalystDisposition.handler(actions.setAnalystDisposition),
    escalateAnalystQueueItem: implementer.escalateAnalystQueueItem.handler(
      actions.escalateAnalystQueueItem,
    ),
    reopenAnalystQueueItem: implementer.reopenAnalystQueueItem.handler(
      actions.reopenAnalystQueueItem,
    ),
    overrideAnalystDisposition: implementer.overrideAnalystDisposition.handler(
      actions.overrideAnalystDisposition,
    ),
    expireAnalystQueueItem: implementer.expireAnalystQueueItem.handler(
      actions.expireAnalystQueueItem,
    ),
    listAnalystDecisions: implementer.listAnalystDecisions.handler(actions.listAnalystDecisions),
    getFraudMetrics: implementer.getFraudMetrics.handler(actions.getFraudMetrics),
  };
}

export type RiskProcedures<TContext extends RiskTransportContext> = ReturnType<
  typeof createRiskProcedures<TContext>
>;
