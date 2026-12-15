import "server-only";

export const ADMIN_USER_ROLES = ["user", "admin"] as const;
export type AdminUserRole = (typeof ADMIN_USER_ROLES)[number];

/** Effective account state after applying any stored ban expiry. */
export const ADMIN_USER_STATUSES = ["active", "suspended"] as const;
export type AdminUserStatus = (typeof ADMIN_USER_STATUSES)[number];

/** Fraud risk levels derived from declared monthly income and spending. */
export const FRAUD_RISK_LEVELS = ["normal", "low_suspicion", "high_suspicion"] as const;
export type FraudRiskLevel = (typeof FRAUD_RISK_LEVELS)[number];

/** Declared monthly DZD amounts, stored in minor units (centimes). */
export interface UserFinancialProfile {
  incomeMinor: number;
  monthlySpendMinor: number;
}

/** Explainable signals used to score how suspicious an admin user looks. */
export interface SuspicionSignals extends UserFinancialProfile {
  banned: boolean;
  emailVerified: boolean;
  /** Null when the identity adapter cannot report the account creation date. */
  accountCreatedAt: Date | null;
}

/** Stable factor codes; presentation layers translate them. */
export const SUSPICION_FACTOR_CODES = [
  "spend_income_ratio",
  "spend_without_income",
  "account_suspended",
  "email_unverified",
  "new_account",
] as const;
export type SuspicionFactorCode = (typeof SUSPICION_FACTOR_CODES)[number];

export interface SuspicionFactor {
  code: SuspicionFactorCode;
  points: number;
}

/** Transparent heuristic indicator, never proof of fraud. */
export interface SuspicionAssessment {
  /** Clamped to 0-100; higher means more suspicion. */
  score: number;
  level: FraudRiskLevel;
  factors: SuspicionFactor[];
}

export interface AdminActor {
  id: string;
  role: AdminUserRole;
  banned: boolean;
}

export interface AdminUser {
  id: string;
  name: string | null;
  email: string;
  role: AdminUserRole;
  banned: boolean;
  emailVerified: boolean;
  /** Account creation date, or null when the identity adapter cannot report it. */
  createdAt: Date | null;
}

/**
 * Admin identity view enriched with the financial profile and the
 * suspicion assessment. `riskLevel` mirrors `suspicion.level` so existing
 * consumers keep one stable band.
 */
export interface AdminUserRisk extends AdminUser, UserFinancialProfile {
  riskLevel: FraudRiskLevel;
  suspicion: SuspicionAssessment;
}

export interface ListAdminUsersInput {
  search?: string;
  role?: AdminUserRole;
  status?: AdminUserStatus;
  /** Derived from the financial profile and account signals, not stored. */
  riskLevel?: FraudRiskLevel;
  page: number;
  limit: number;
}

export interface ListAdminUsersResult {
  users: AdminUser[];
  total: number;
}

export interface ListAdminUsersRiskResult {
  users: AdminUserRisk[];
  total: number;
}

export interface CreateAdminUserInput {
  name: string;
  email: string;
  password: string;
  role: AdminUserRole;
}

export type AdminAuditAction =
  | "admin.user.created"
  | "admin.user.role_changed"
  | "admin.user.ban_changed";

export interface AdminAuditEvent {
  action: AdminAuditAction;
  actorId: string;
  targetId: string;
  metadata: Record<string, string | number | boolean | null>;
  occurredAt: Date;
}
