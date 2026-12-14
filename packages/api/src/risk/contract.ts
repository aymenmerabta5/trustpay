import { oc } from "@orpc/contract";
import {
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
} from "./schemas";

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
};
