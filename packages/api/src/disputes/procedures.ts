import { implement } from "@orpc/server";
import { createDisputesActions } from "./actions";
import { disputesContract } from "./contract";
import type { DisputesTransportContext } from "./context";

export function createDisputesProcedures<TContext extends DisputesTransportContext>() {
  const implementer = implement<typeof disputesContract, TContext>(disputesContract);
  const actions = createDisputesActions();
  return {
    openDispute: implementer.openDispute.handler(actions.openDispute),
    listDisputes: implementer.listDisputes.handler(actions.listDisputes),
    getDispute: implementer.getDispute.handler(actions.getDispute),
    submitEvidence: implementer.submitEvidence.handler(actions.submitEvidence),
    addDisputeMessage: implementer.addDisputeMessage.handler(actions.addDisputeMessage),
    escalateDispute: implementer.escalateDispute.handler(actions.escalateDispute),
    withdrawDispute: implementer.withdrawDispute.handler(actions.withdrawDispute),
    resolveDispute: implementer.resolveDispute.handler(actions.resolveDispute),
    listDisputeEvents: implementer.listDisputeEvents.handler(actions.listDisputeEvents),
    getDisputeMetrics: implementer.getDisputeMetrics.handler(actions.getDisputeMetrics),
    exportDisputeAudit: implementer.exportDisputeAudit.handler(actions.exportDisputeAudit),
  };
}

export type DisputesProcedures<TContext extends DisputesTransportContext> = ReturnType<
  typeof createDisputesProcedures<TContext>
>;
