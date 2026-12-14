import "server-only";

export {
  createRiskService,
  createRiskPort,
  type RiskService,
  type RiskServiceDependencies,
} from "./service";
export { RiskError, RISK_ERROR_CODES, isRiskError, type RiskErrorCode } from "./errors";
export {
  DEFAULT_RISK_RULES,
  RISK_DECISION_PRECEDENCE,
  evaluateRules,
  ruleFires,
  ruleTypeOf,
  scopeMatchesAction,
  type RiskDecisionValue,
  type RiskEvaluationInternal,
  type RiskRequestLike,
  type RiskRuleHitInternal,
  type RiskRuleLike,
  type RiskRuleType,
  type RiskSignals,
} from "./pure";
export type {
  BlacklistEntry,
  BlacklistKind,
  ChallengeIntentRecord,
  ChallengePayload,
  CreateRuleInput,
  EvaluateRiskRequest,
  ReviewDecision,
  RiskActor,
  RiskAnalytics,
  RiskAnalyticsPoint,
  RiskAnalyticsTotals,
  RiskEvaluationResult,
  RiskEventRecord,
  RiskPage,
  RiskRuleInsight,
  RiskRuleRecord,
  UpdateRuleInput,
} from "./contracts";
export type { ChallengeResumeExecutor, OtpPort } from "./ports";
