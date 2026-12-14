import "server-only";

export {
  createRiskService,
  createRiskPort,
  type RiskService,
  type RiskServiceDependencies,
} from "./service";
export {
  createFraudService,
  type FraudService,
  type FraudServiceDependencies,
} from "./fraud-service";
export {
  FRAUD_MODEL_BUNDLE,
  FRAUD_MODEL_VERSION,
  FRAUD_THRESHOLDS,
  detectQrFraud,
  scoreFraudFeatures,
  type FraudDetectionResult,
  type FraudModelBundle,
  type FraudModelPipeline,
} from "./fraud/model";
export {
  DEFAULT_FRAUD_COST_MATRIX,
  FRAUD_AMOUNT_BANDS,
  actionToDecision,
  amountBandFor,
  decideFraudAction,
  decisionToAction,
  fraudActionCosts,
  thresholdsForAmount,
  type FraudAction,
  type FraudActionCosts,
  type FraudAmountBand,
  type FraudAmountBandSpec,
  type FraudCostDecision,
  type FraudCostFriction,
  type FraudCostMatrix,
} from "./fraud/cost-policy";
export {
  FRAUD_DECISION_SEVERITY,
  assessFraud,
  describeFraudSignals,
  evaluateFraudRules,
  maxDecision,
  scoreToDecision,
  validateThresholds,
  type FraudAssessment,
  type FraudDecisionValue,
  type FraudPolicyConfig,
  type FraudReasonCode,
  type FraudRuleContext,
  type FraudThresholds,
} from "./fraud/policy";
export {
  buildFraudFeatures,
  isNightHour,
  type FraudFeatureInput,
  type FraudFeatures,
  type FraudFeatureLayout,
} from "./fraud/features";
export {
  calcHash,
  predictFraudProbability,
  predictMargin,
  type CatBoostModel,
  type CatBoostTree,
  type CtrTable,
} from "./fraud/catboost-runtime";
export type {
  AnalystDecisionAction,
  AnalystDecisionRecord,
  AnalystDisposition,
  AnalystQueueItem,
  AnalystQueueStatus,
  DispositionSource,
  FraudEnvironment,
  FraudMetrics,
  FraudReasonCode as FraudReasonCodeSnapshot,
  FraudScoreResult,
  FraudVelocitySignals,
  ScoreQrPaymentInput,
} from "./fraud-contracts";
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
