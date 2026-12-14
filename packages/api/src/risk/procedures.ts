import { implement } from "@orpc/server";
import { createRiskActions } from "./actions";
import { riskContract } from "./contract";
import type { RiskTransportContext } from "./context";

export function createRiskProcedures<TContext extends RiskTransportContext>() {
  const implementer = implement<typeof riskContract, TContext>(riskContract);
  const actions = createRiskActions();
  return {
    evaluateRisk: implementer.evaluateRisk.handler(actions.evaluateRisk),
    listRules: implementer.listRules.handler(actions.listRules),
    createRule: implementer.createRule.handler(actions.createRule),
    updateRule: implementer.updateRule.handler(actions.updateRule),
    deleteRule: implementer.deleteRule.handler(actions.deleteRule),
    listRiskEvents: implementer.listRiskEvents.handler(actions.listRiskEvents),
    listFraudQueue: implementer.listFraudQueue.handler(actions.listFraudQueue),
    reviewRiskEvent: implementer.reviewRiskEvent.handler(actions.reviewRiskEvent),
  };
}

export type RiskProcedures<TContext extends RiskTransportContext> = ReturnType<
  typeof createRiskProcedures<TContext>
>;
