import { implement } from "@orpc/server";
import { createPaymentsAdminActions } from "./actions";
import { paymentsAdminContract } from "./contract";
import type { AdminTransportContext } from "./context";

export function createPaymentsAdminProcedures<TContext extends AdminTransportContext>() {
  const implementer = implement<typeof paymentsAdminContract, TContext>(paymentsAdminContract);
  const actions = createPaymentsAdminActions<TContext>();
  return {
    getMetrics: implementer.getMetrics.handler(actions.getMetrics),
    getOverview: implementer.getOverview.handler(actions.getOverview),
    listAuditLogs: implementer.listAuditLogs.handler(actions.listAuditLogs),
    freezeWallet: implementer.freezeWallet.handler(actions.freezeWallet),
    unfreezeWallet: implementer.unfreezeWallet.handler(actions.unfreezeWallet),
    listUsersRisk: implementer.listUsersRisk.handler(actions.listUsersRisk),
    listFraudCases: implementer.listFraudCases.handler(actions.listFraudCases),
    getFraudCase: implementer.getFraudCase.handler(actions.getFraudCase),
    claimFraudCase: implementer.claimFraudCase.handler(actions.claimFraudCase),
    assignFraudCase: implementer.assignFraudCase.handler(actions.assignFraudCase),
    closeFraudCase: implementer.closeFraudCase.handler(actions.closeFraudCase),
    listActiveLearningBatch: implementer.listActiveLearningBatch.handler(
      actions.listActiveLearningBatch,
    ),
    getSecondaryReviewSample: implementer.getSecondaryReviewSample.handler(
      actions.getSecondaryReviewSample,
    ),
    recordSecondaryReview: implementer.recordSecondaryReview.handler(actions.recordSecondaryReview),
    getSecondaryReviewMetrics: implementer.getSecondaryReviewMetrics.handler(
      actions.getSecondaryReviewMetrics,
    ),
    getFraudLabelMetrics: implementer.getFraudLabelMetrics.handler(actions.getFraudLabelMetrics),
    getFraudRetrainingDecision: implementer.getFraudRetrainingDecision.handler(
      actions.getFraudRetrainingDecision,
    ),
  };
}

export type PaymentsAdminProcedures<TContext extends AdminTransportContext> = ReturnType<
  typeof createPaymentsAdminProcedures<TContext>
>;
