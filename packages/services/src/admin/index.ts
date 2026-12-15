export { createAdminService, type AdminService, type AdminServiceDependencies } from "./facade";
export { AdminServiceError } from "./errors";
export {
  assertAdminActor,
  assertCanChangeBan,
  assertCanChangeRole,
  assessSuspicion,
  classifyFraudRisk,
  HIGH_SUSPICION_MIN_SCORE,
  LOW_SUSPICION_MAX_SPEND_INCOME_RATIO,
  LOW_SUSPICION_MIN_SCORE,
  MAX_SUSPICION_SCORE,
  NEW_ACCOUNT_MAX_AGE_DAYS,
  NORMAL_MAX_SPEND_INCOME_RATIO,
  SUSPICION_WEIGHTS,
  type AdminPolicyErrorCode,
} from "./policy";
export {
  ADMIN_USER_ROLES,
  ADMIN_USER_STATUSES,
  FRAUD_RISK_LEVELS,
  SUSPICION_FACTOR_CODES,
} from "./contracts";
export type {
  AdminActor,
  AdminAuditAction,
  AdminAuditEvent,
  AdminUser,
  AdminUserRisk,
  AdminUserRole,
  AdminUserStatus,
  CreateAdminUserInput,
  FraudRiskLevel,
  ListAdminUsersInput,
  ListAdminUsersResult,
  ListAdminUsersRiskResult,
  SuspicionAssessment,
  SuspicionFactor,
  SuspicionFactorCode,
  SuspicionSignals,
  UserFinancialProfile,
} from "./contracts";
export type {
  AdminAuditPort,
  AdminIdentityPort,
  AdminUserCreationPort,
  AdminUserFinancialsPort,
  CreateAdminUserCommand,
} from "./ports";
export { createBetterAuthAdminIdentityPort, type BetterAuthAdminApi } from "./better-auth-adapter";
