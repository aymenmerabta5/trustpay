import { oc } from "@orpc/contract";
import {
  emptyInputSchema,
  evaluateRiskInputSchema,
  evaluateRiskOutputSchema,
  listRulesInputSchema,
  listRulesOutputSchema,
  createRuleInputSchema,
  createRuleOutputSchema,
  updateRuleInputSchema,
  updateRuleOutputSchema,
  deleteRuleInputSchema,
  deleteRuleOutputSchema,
  listRiskEventsInputSchema,
  listRiskEventsOutputSchema,
  listFraudQueueInputSchema,
  listFraudQueueOutputSchema,
  reviewRiskEventInputSchema,
  reviewRiskEventOutputSchema,
  riskAnalyticsInputSchema,
  riskAnalyticsOutputSchema,
  // Additive (A08)
  createChallengeInputSchema,
  createChallengeOutputSchema,
  getChallengeInputSchema,
  getChallengeOutputSchema,
  verifyChallengeInputSchema,
  verifyChallengeOutputSchema,
  listBlacklistInputSchema,
  listBlacklistOutputSchema,
  addBlacklistEntryInputSchema,
  addBlacklistEntryOutputSchema,
  removeBlacklistEntryInputSchema,
  removeBlacklistEntryOutputSchema,
  setAccountLockedInputSchema,
  setAccountLockedOutputSchema,
  // C1 QR fraud detection
  scoreQrPaymentInputSchema,
  scoreQrPaymentOutputSchema,
  getFraudAssessmentInputSchema,
  getFraudAssessmentOutputSchema,
  getFraudPolicyConfigInputSchema,
  getFraudPolicyConfigOutputSchema,
  updateFraudPolicyConfigInputSchema,
  updateFraudPolicyConfigOutputSchema,
  listAnalystQueueInputSchema,
  listAnalystQueueOutputSchema,
  analystQueueIdInputSchema,
  analystQueueItemOutputSchema,
  assignAnalystQueueInputSchema,
  setAnalystDispositionInputSchema,
  escalateAnalystQueueInputSchema,
  reopenAnalystQueueInputSchema,
  overrideAnalystDispositionInputSchema,
  listAnalystDecisionsInputSchema,
  listAnalystDecisionsOutputSchema,
  getFraudMetricsInputSchema,
  getFraudMetricsOutputSchema,
  // Monitoring, champion/challenger, provenance and rule governance
  driftOverviewDtoSchema,
  runDriftSnapshotInputSchema,
  runDriftSnapshotOutputSchema,
  listDriftSnapshotsInputSchema,
  listDriftSnapshotsOutputSchema,
  listDriftAlertsInputSchema,
  listDriftAlertsOutputSchema,
  driftAlertIdInputSchema,
  acknowledgeDriftAlertOutputSchema,
  listFraudModelsInputSchema,
  listFraudModelsOutputSchema,
  registerFraudModelInputSchema,
  registerFraudModelOutputSchema,
  modelIdInputSchema,
  modelMutationOutputSchema,
  startModelShadowInputSchema,
  activateFraudModelInputSchema,
  rollbackFraudModelInputSchema,
  evaluateChallengerInputSchema,
  evaluateChallengerOutputSchema,
  listDecisionAuditInputSchema,
  listDecisionAuditOutputSchema,
  auditChainVerificationInputSchema,
  auditChainVerificationOutputSchema,
  setRuleKillSwitchInputSchema,
  setRuleKillSwitchOutputSchema,
  promoteRuleInputSchema,
  promoteRuleOutputSchema,
} from "./schemas";
import { riskControlContract } from "./control";

const riskContractErrors = {
  UNAUTHORIZED: { message: "Authentication is required" },
  FORBIDDEN: { message: "The operation is not permitted" },
  NOT_FOUND: { message: "The resource was not found" },
  BAD_REQUEST: { message: "The request is invalid" },
  CONFLICT: { message: "The request conflicts with current state" },
  NOT_IMPLEMENTED: { message: "Reserved for Wave 1 implementation" },
  INTERNAL_SERVER_ERROR: { message: "The operation could not be committed" },
} as const;

export const riskContract = {
  evaluateRisk: oc
    .route({ method: "POST", path: "/payments/risk/evaluate" })
    .errors(riskContractErrors)
    .input(evaluateRiskInputSchema)
    .output(evaluateRiskOutputSchema),
  listRules: oc
    .route({ method: "GET", path: "/payments/risk/rules" })
    .errors(riskContractErrors)
    .input(listRulesInputSchema)
    .output(listRulesOutputSchema),
  createRule: oc
    .route({ method: "POST", path: "/payments/risk/rules" })
    .errors(riskContractErrors)
    .input(createRuleInputSchema)
    .output(createRuleOutputSchema),
  updateRule: oc
    .route({ method: "POST", path: "/payments/risk/rules/{ruleId}" })
    .errors(riskContractErrors)
    .input(updateRuleInputSchema)
    .output(updateRuleOutputSchema),
  deleteRule: oc
    .route({ method: "POST", path: "/payments/risk/rules/{ruleId}/delete" })
    .errors(riskContractErrors)
    .input(deleteRuleInputSchema)
    .output(deleteRuleOutputSchema),
  listRiskEvents: oc
    .route({ method: "GET", path: "/payments/risk/events" })
    .errors(riskContractErrors)
    .input(listRiskEventsInputSchema)
    .output(listRiskEventsOutputSchema),
  listFraudQueue: oc
    .route({ method: "GET", path: "/payments/risk/fraud-queue" })
    .errors(riskContractErrors)
    .input(listFraudQueueInputSchema)
    .output(listFraudQueueOutputSchema),
  reviewRiskEvent: oc
    .route({ method: "POST", path: "/payments/risk/events/{eventId}/review" })
    .errors(riskContractErrors)
    .input(reviewRiskEventInputSchema)
    .output(reviewRiskEventOutputSchema),
  /** Additive (A12): admin fraud analytics (trend, top rules, recent events). */
  getAnalytics: oc
    .route({ method: "GET", path: "/payments/risk/analytics" })
    .errors(riskContractErrors)
    .input(riskAnalyticsInputSchema)
    .output(riskAnalyticsOutputSchema),
  // Additive (A08): step-up challenge intents (OTP resume), blacklist, lock.
  createChallenge: oc
    .route({ method: "POST", path: "/payments/risk/challenges" })
    .errors(riskContractErrors)
    .input(createChallengeInputSchema)
    .output(createChallengeOutputSchema),
  getChallenge: oc
    .route({ method: "GET", path: "/payments/risk/challenges/{challengeId}" })
    .errors(riskContractErrors)
    .input(getChallengeInputSchema)
    .output(getChallengeOutputSchema),
  verifyChallenge: oc
    .route({ method: "POST", path: "/payments/risk/challenges/{challengeId}/verify" })
    .errors(riskContractErrors)
    .input(verifyChallengeInputSchema)
    .output(verifyChallengeOutputSchema),
  listBlacklist: oc
    .route({ method: "GET", path: "/payments/risk/blacklist" })
    .errors(riskContractErrors)
    .input(listBlacklistInputSchema)
    .output(listBlacklistOutputSchema),
  addBlacklistEntry: oc
    .route({ method: "POST", path: "/payments/risk/blacklist" })
    .errors(riskContractErrors)
    .input(addBlacklistEntryInputSchema)
    .output(addBlacklistEntryOutputSchema),
  removeBlacklistEntry: oc
    .route({ method: "POST", path: "/payments/risk/blacklist/remove" })
    .errors(riskContractErrors)
    .input(removeBlacklistEntryInputSchema)
    .output(removeBlacklistEntryOutputSchema),
  setAccountLocked: oc
    .route({ method: "POST", path: "/payments/risk/accounts/{userId}/lock" })
    .errors(riskContractErrors)
    .input(setAccountLockedInputSchema)
    .output(setAccountLockedOutputSchema),
  // C1: QR fraud detection, analyst queue and decision log.
  scoreQrPayment: oc
    .route({ method: "POST", path: "/payments/risk/qr/score" })
    .errors(riskContractErrors)
    .input(scoreQrPaymentInputSchema)
    .output(scoreQrPaymentOutputSchema),
  getFraudAssessment: oc
    .route({ method: "GET", path: "/payments/risk/qr/assessments/{assessmentId}" })
    .errors(riskContractErrors)
    .input(getFraudAssessmentInputSchema)
    .output(getFraudAssessmentOutputSchema),
  getFraudPolicyConfig: oc
    .route({ method: "GET", path: "/payments/risk/qr/policy-config" })
    .errors(riskContractErrors)
    .input(getFraudPolicyConfigInputSchema)
    .output(getFraudPolicyConfigOutputSchema),
  updateFraudPolicyConfig: oc
    .route({ method: "POST", path: "/payments/risk/qr/policy-config" })
    .errors(riskContractErrors)
    .input(updateFraudPolicyConfigInputSchema)
    .output(updateFraudPolicyConfigOutputSchema),
  listAnalystQueue: oc
    .route({ method: "GET", path: "/payments/risk/analyst-queue" })
    .errors(riskContractErrors)
    .input(listAnalystQueueInputSchema)
    .output(listAnalystQueueOutputSchema),
  getAnalystQueueItem: oc
    .route({ method: "GET", path: "/payments/risk/analyst-queue/{queueId}" })
    .errors(riskContractErrors)
    .input(analystQueueIdInputSchema)
    .output(analystQueueItemOutputSchema),
  claimAnalystQueueItem: oc
    .route({ method: "POST", path: "/payments/risk/analyst-queue/{queueId}/claim" })
    .errors(riskContractErrors)
    .input(analystQueueIdInputSchema)
    .output(analystQueueItemOutputSchema),
  assignAnalystQueueItem: oc
    .route({ method: "POST", path: "/payments/risk/analyst-queue/{queueId}/assign" })
    .errors(riskContractErrors)
    .input(assignAnalystQueueInputSchema)
    .output(analystQueueItemOutputSchema),
  releaseAnalystQueueItem: oc
    .route({ method: "POST", path: "/payments/risk/analyst-queue/{queueId}/release" })
    .errors(riskContractErrors)
    .input(analystQueueIdInputSchema)
    .output(analystQueueItemOutputSchema),
  setAnalystDisposition: oc
    .route({ method: "POST", path: "/payments/risk/analyst-queue/{queueId}/disposition" })
    .errors(riskContractErrors)
    .input(setAnalystDispositionInputSchema)
    .output(analystQueueItemOutputSchema),
  escalateAnalystQueueItem: oc
    .route({ method: "POST", path: "/payments/risk/analyst-queue/{queueId}/escalate" })
    .errors(riskContractErrors)
    .input(escalateAnalystQueueInputSchema)
    .output(analystQueueItemOutputSchema),
  reopenAnalystQueueItem: oc
    .route({ method: "POST", path: "/payments/risk/analyst-queue/{queueId}/reopen" })
    .errors(riskContractErrors)
    .input(reopenAnalystQueueInputSchema)
    .output(analystQueueItemOutputSchema),
  overrideAnalystDisposition: oc
    .route({ method: "POST", path: "/payments/risk/analyst-queue/{queueId}/override" })
    .errors(riskContractErrors)
    .input(overrideAnalystDispositionInputSchema)
    .output(analystQueueItemOutputSchema),
  expireAnalystQueueItem: oc
    .route({ method: "POST", path: "/payments/risk/analyst-queue/{queueId}/expire" })
    .errors(riskContractErrors)
    .input(analystQueueIdInputSchema)
    .output(analystQueueItemOutputSchema),
  listAnalystDecisions: oc
    .route({ method: "GET", path: "/payments/risk/analyst-decisions" })
    .errors(riskContractErrors)
    .input(listAnalystDecisionsInputSchema)
    .output(listAnalystDecisionsOutputSchema),
  getFraudMetrics: oc
    .route({ method: "GET", path: "/payments/risk/fraud-metrics" })
    .errors(riskContractErrors)
    .input(getFraudMetricsInputSchema)
    .output(getFraudMetricsOutputSchema),
  // Monitoring, champion/challenger, provenance and rules governance.
  getRiskMonitoringOverview: oc
    .route({ method: "GET", path: "/payments/risk/monitoring/overview" })
    .errors(riskContractErrors)
    .input(emptyInputSchema)
    .output(driftOverviewDtoSchema),
  runDriftSnapshot: oc
    .route({ method: "POST", path: "/payments/risk/monitoring/drift" })
    .errors(riskContractErrors)
    .input(runDriftSnapshotInputSchema)
    .output(runDriftSnapshotOutputSchema),
  listDriftSnapshots: oc
    .route({ method: "GET", path: "/payments/risk/monitoring/drift" })
    .errors(riskContractErrors)
    .input(listDriftSnapshotsInputSchema)
    .output(listDriftSnapshotsOutputSchema),
  listDriftAlerts: oc
    .route({ method: "GET", path: "/payments/risk/monitoring/alerts" })
    .errors(riskContractErrors)
    .input(listDriftAlertsInputSchema)
    .output(listDriftAlertsOutputSchema),
  acknowledgeDriftAlert: oc
    .route({ method: "POST", path: "/payments/risk/monitoring/alerts/{alertId}/acknowledge" })
    .errors(riskContractErrors)
    .input(driftAlertIdInputSchema)
    .output(acknowledgeDriftAlertOutputSchema),
  listFraudModels: oc
    .route({ method: "GET", path: "/payments/risk/models" })
    .errors(riskContractErrors)
    .input(listFraudModelsInputSchema)
    .output(listFraudModelsOutputSchema),
  registerFraudModel: oc
    .route({ method: "POST", path: "/payments/risk/models" })
    .errors(riskContractErrors)
    .input(registerFraudModelInputSchema)
    .output(registerFraudModelOutputSchema),
  startModelShadow: oc
    .route({ method: "POST", path: "/payments/risk/models/{modelId}/shadow" })
    .errors(riskContractErrors)
    .input(startModelShadowInputSchema)
    .output(modelMutationOutputSchema),
  activateFraudModel: oc
    .route({ method: "POST", path: "/payments/risk/models/{modelId}/activate" })
    .errors(riskContractErrors)
    .input(activateFraudModelInputSchema)
    .output(modelMutationOutputSchema),
  retireFraudModel: oc
    .route({ method: "POST", path: "/payments/risk/models/{modelId}/retire" })
    .errors(riskContractErrors)
    .input(modelIdInputSchema)
    .output(modelMutationOutputSchema),
  rollbackFraudModel: oc
    .route({ method: "POST", path: "/payments/risk/models/rollback" })
    .errors(riskContractErrors)
    .input(rollbackFraudModelInputSchema)
    .output(modelMutationOutputSchema),
  evaluateChallenger: oc
    .route({ method: "GET", path: "/payments/risk/models/{modelId}/promotion" })
    .errors(riskContractErrors)
    .input(evaluateChallengerInputSchema)
    .output(evaluateChallengerOutputSchema),
  listDecisionAudit: oc
    .route({ method: "GET", path: "/payments/risk/audit/decisions" })
    .errors(riskContractErrors)
    .input(listDecisionAuditInputSchema)
    .output(listDecisionAuditOutputSchema),
  verifyRiskAuditChains: oc
    .route({ method: "GET", path: "/payments/risk/audit/verify" })
    .errors(riskContractErrors)
    .input(auditChainVerificationInputSchema)
    .output(auditChainVerificationOutputSchema),
  setRuleKillSwitch: oc
    .route({ method: "POST", path: "/payments/risk/rules/{ruleId}/kill" })
    .errors(riskContractErrors)
    .input(setRuleKillSwitchInputSchema)
    .output(setRuleKillSwitchOutputSchema),
  promoteRule: oc
    .route({ method: "POST", path: "/payments/risk/rules/{ruleId}/promote" })
    .errors(riskContractErrors)
    .input(promoteRuleInputSchema)
    .output(promoteRuleOutputSchema),
  // Mission Control: runs, approvals, live feed and kill-switch state.
  control: riskControlContract,
};
