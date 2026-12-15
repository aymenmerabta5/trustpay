import { oc } from "@orpc/contract";
import {
  getMetricsInputSchema,
  getMetricsOutputSchema,
  adminOverviewInputSchema,
  adminOverviewOutputSchema,
  listAuditLogsInputSchema,
  listAuditLogsOutputSchema,
  freezeWalletInputSchema,
  freezeWalletOutputSchema,
  unfreezeWalletInputSchema,
  unfreezeWalletOutputSchema,
  listUsersRiskInputSchema,
  listUsersRiskOutputSchema,
  listFraudCasesInputSchema,
  listFraudCasesOutputSchema,
  fraudCaseKeyInputSchema,
  getFraudCaseOutputSchema,
  assignFraudCaseInputSchema,
  closeFraudCaseInputSchema,
  fraudLabelMetricsInputSchema,
  fraudLabelMetricsOutputSchema,
  activeLearningInputSchema,
  activeLearningOutputSchema,
  recordSecondaryReviewInputSchema,
  recordSecondaryReviewOutputSchema,
  secondaryReviewMetricsInputSchema,
  secondaryReviewMetricsOutputSchema,
  secondaryReviewSampleInputSchema,
  secondaryReviewSampleOutputSchema,
  fraudRetrainingDecisionInputSchema,
  fraudRetrainingDecisionOutputSchema,
} from "./schemas";

const adminContractErrors = {
  UNAUTHORIZED: { message: "Authentication is required" },
  FORBIDDEN: { message: "The operation is not permitted" },
  NOT_FOUND: { message: "The resource was not found" },
  BAD_REQUEST: { message: "The request is invalid" },
  CONFLICT: { message: "The request conflicts with current state" },
  NOT_IMPLEMENTED: { message: "Reserved for Wave 1 implementation" },
  INTERNAL_SERVER_ERROR: { message: "The operation could not be committed" },
} as const;

export const paymentsAdminContract = {
  getMetrics: oc
    .route({ method: "GET", path: "/payments/admin/metrics" })
    .errors(adminContractErrors)
    .input(getMetricsInputSchema)
    .output(getMetricsOutputSchema),
  /** Additive (A12): chart-ready operations overview for the admin dashboard. */
  getOverview: oc
    .route({ method: "GET", path: "/payments/admin/overview" })
    .errors(adminContractErrors)
    .input(adminOverviewInputSchema)
    .output(adminOverviewOutputSchema),
  listAuditLogs: oc
    .route({ method: "GET", path: "/payments/admin/audit-logs" })
    .errors(adminContractErrors)
    .input(listAuditLogsInputSchema)
    .output(listAuditLogsOutputSchema),
  freezeWallet: oc
    .route({ method: "POST", path: "/payments/admin/wallets/{walletId}/freeze" })
    .errors(adminContractErrors)
    .input(freezeWalletInputSchema)
    .output(freezeWalletOutputSchema),
  unfreezeWallet: oc
    .route({ method: "POST", path: "/payments/admin/wallets/{walletId}/unfreeze" })
    .errors(adminContractErrors)
    .input(unfreezeWalletInputSchema)
    .output(unfreezeWalletOutputSchema),
  listUsersRisk: oc
    .route({ method: "GET", path: "/payments/admin/risk/users" })
    .errors(adminContractErrors)
    .input(listUsersRiskInputSchema)
    .output(listUsersRiskOutputSchema),
  /** C1: entity-correlated fraud cases persisted from the analyst queue. */
  listFraudCases: oc
    .route({ method: "GET", path: "/payments/admin/fraud/cases" })
    .errors(adminContractErrors)
    .input(listFraudCasesInputSchema)
    .output(listFraudCasesOutputSchema),
  /** C1: one case with its linked payments and per-payment top-3 reasons. */
  getFraudCase: oc
    .route({ method: "GET", path: "/payments/admin/fraud/cases/{caseKey}" })
    .errors(adminContractErrors)
    .input(fraudCaseKeyInputSchema)
    .output(getFraudCaseOutputSchema),
  /** C1: claim a case for the calling analyst. */
  claimFraudCase: oc
    .route({ method: "POST", path: "/payments/admin/fraud/cases/{caseKey}/claim" })
    .errors(adminContractErrors)
    .input(fraudCaseKeyInputSchema)
    .output(getFraudCaseOutputSchema),
  /** C1: supervisor assigns a case to an analyst. */
  assignFraudCase: oc
    .route({ method: "POST", path: "/payments/admin/fraud/cases/{caseKey}/assign" })
    .errors(adminContractErrors)
    .input(assignFraudCaseInputSchema)
    .output(getFraudCaseOutputSchema),
  /** C1: close a case with a final disposition. */
  closeFraudCase: oc
    .route({ method: "POST", path: "/payments/admin/fraud/cases/{caseKey}/close" })
    .errors(adminContractErrors)
    .input(closeFraudCaseInputSchema)
    .output(getFraudCaseOutputSchema),
  /** C1: uncertainty-ranked active-learning batch over open queue items. */
  listActiveLearningBatch: oc
    .route({ method: "GET", path: "/payments/admin/fraud/labels/active-learning" })
    .errors(adminContractErrors)
    .input(activeLearningInputSchema)
    .output(activeLearningOutputSchema),
  /** C1: deterministic sample of labels awaiting a second rater. */
  getSecondaryReviewSample: oc
    .route({ method: "GET", path: "/payments/admin/fraud/labels/secondary-review/sample" })
    .errors(adminContractErrors)
    .input(secondaryReviewSampleInputSchema)
    .output(secondaryReviewSampleOutputSchema),
  /** C1: record a second analyst's independent disposition (Cohen's kappa). */
  recordSecondaryReview: oc
    .route({ method: "POST", path: "/payments/admin/fraud/labels/secondary-review" })
    .errors(adminContractErrors)
    .input(recordSecondaryReviewInputSchema)
    .output(recordSecondaryReviewOutputSchema),
  /** C1: inter-rater agreement over every recorded secondary review. */
  getSecondaryReviewMetrics: oc
    .route({ method: "GET", path: "/payments/admin/fraud/labels/secondary-review/metrics" })
    .errors(adminContractErrors)
    .input(secondaryReviewMetricsInputSchema)
    .output(secondaryReviewMetricsOutputSchema),
  /** C1: label quality, censoring and maturity from the persisted label store. */
  getFraudLabelMetrics: oc
    .route({ method: "GET", path: "/payments/admin/fraud/labels/metrics" })
    .errors(adminContractErrors)
    .input(fraudLabelMetricsInputSchema)
    .output(fraudLabelMetricsOutputSchema),
  /** C1: retraining decision from persisted labels plus persisted drift alerts. */
  getFraudRetrainingDecision: oc
    .route({ method: "GET", path: "/payments/admin/fraud/retraining-decision" })
    .errors(adminContractErrors)
    .input(fraudRetrainingDecisionInputSchema)
    .output(fraudRetrainingDecisionOutputSchema),
};
