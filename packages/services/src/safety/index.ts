import "server-only";

export { createSafetyService, type SafetyService, type SafetyServiceDependencies } from "./service";
export { SafetyError, SAFETY_ERROR_CODES, isSafetyError, type SafetyErrorCode } from "./errors";
export {
  DAILY_LIMIT_BY_KYC_TIER,
  DAILY_LIMIT_OVERRIDE_ENV,
  DEFAULT_DAILY_LIMIT_MINOR,
  DEFAULT_DAY_OFFSET_MINUTES,
  DEFAULT_LIMIT_CURRENCY,
  MS_PER_DAY,
  dailyLimitForKycTier,
  evaluateDailyLimit,
  isMinorAmount,
  isUuid,
  normalizeFraudReasonCodes,
  normalizeReceiptReference,
  parseDailyLimitOverride,
  startOfLocalDay,
  type DailyLimitEvaluation,
} from "./pure";
export {
  SAFETY_PERMISSIONS,
  SAFETY_ROLE_MATRIX,
  hasSafetyPermission,
  requireSafetyPermission,
  safetyPermissionsForRole,
  type SafetyPermission,
} from "./rbac";
export {
  LEGAL_HOLD_ACTIONS,
  activeLegalHoldsFor,
  ageInDays,
  isLegalHoldActive,
  isSubjectHeld,
  planRetention,
  type LegalHold,
  type RetentionAction,
  type RetentionCandidate,
  type RetentionDecision,
  type RetentionReason,
} from "./retention";
export {
  RETENTION_BATCH_SIZE,
  createRetentionService,
  type RetentionService,
  type RetentionServiceDependencies,
} from "./retention-service";
export type {
  AnalystCasePage,
  CustomerFraudReport,
  DailyLimitStatus,
  FraudReportInput,
  FraudReportResult,
  LegalHoldInput,
  LegalHoldRecord,
  ReceiptVerification,
  RetentionSweepResult,
  SafetyActor,
  SafetyOverview,
  TrustedMerchant,
} from "./contracts";
