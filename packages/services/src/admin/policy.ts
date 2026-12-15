import "server-only";
import { AdminServiceError } from "./errors";
import type {
  AdminActor,
  AdminUser,
  AdminUserRole,
  FraudRiskLevel,
  SuspicionAssessment,
  SuspicionFactor,
  SuspicionSignals,
  UserFinancialProfile,
} from "./contracts";

export type AdminPolicyErrorCode =
  | "ADMIN_FORBIDDEN"
  | "ADMIN_ACTOR_BANNED"
  | "ADMIN_SELF_ACTION"
  | "ADMIN_LAST_ADMIN";

/** Spending up to this share of income is considered normal. */
export const NORMAL_MAX_SPEND_INCOME_RATIO = 1;
/** Spending up to this share of income is a low suspicion; above is high. */
export const LOW_SUSPICION_MAX_SPEND_INCOME_RATIO = 1.5;

/**
 * Classifies fraud risk from the declared monthly DZD income and spending
 * (minor units):
 * - `normal`: spending does not exceed income (or nothing is spent).
 * - `low_suspicion`: spending is above income but at most 1.5x income.
 * - `high_suspicion`: spending exceeds 1.5x income, or is declared with no income.
 */
export function classifyFraudRisk(profile: UserFinancialProfile): FraudRiskLevel {
  const income = Math.max(0, profile.incomeMinor);
  const spend = Math.max(0, profile.monthlySpendMinor);
  if (spend <= 0) return "normal";
  if (income <= 0) return "high_suspicion";
  const ratio = spend / income;
  if (ratio <= NORMAL_MAX_SPEND_INCOME_RATIO) return "normal";
  if (ratio <= LOW_SUSPICION_MAX_SPEND_INCOME_RATIO) return "low_suspicion";
  return "high_suspicion";
}

/** Points contributed by each suspicion signal. They sum to at most 100. */
export const SUSPICION_WEIGHTS = {
  spendAboveIncome: 30,
  spendAboveIncomeHigh: 60,
  spendWithoutIncome: 65,
  accountSuspended: 20,
  emailUnverified: 10,
  newAccount: 10,
} as const;

export const MAX_SUSPICION_SCORE = 100;
/** Bands shared with the risk level: below is normal, then low, then high. */
export const LOW_SUSPICION_MIN_SCORE = 25;
export const HIGH_SUSPICION_MIN_SCORE = 60;
/** Accounts younger than this are still considered freshly created. */
export const NEW_ACCOUNT_MAX_AGE_DAYS = 7;

function suspicionLevel(score: number): FraudRiskLevel {
  if (score >= HIGH_SUSPICION_MIN_SCORE) return "high_suspicion";
  if (score >= LOW_SUSPICION_MIN_SCORE) return "low_suspicion";
  return "normal";
}

/**
 * Builds a transparent 0-100 suspicion index from the signals the admin
 * console already reads. Each factor is reported with its points so an
 * administrator can see why an account looks risky:
 * - spending above declared income (30, or 60 above 1.5x);
 * - spending with no declared income (65);
 * - suspended account (20);
 * - unverified email (10);
 * - account younger than {@link NEW_ACCOUNT_MAX_AGE_DAYS} days (10).
 *
 * This is a heuristic indicator, not proof of fraud, and it never replaces
 * human review. A missing creation date simply skips the age factor.
 */
export function assessSuspicion(
  signals: SuspicionSignals,
  now: Date = new Date(),
): SuspicionAssessment {
  const factors: SuspicionFactor[] = [];
  const income = Math.max(0, signals.incomeMinor);
  const spend = Math.max(0, signals.monthlySpendMinor);
  if (spend > 0) {
    if (income <= 0) {
      factors.push({ code: "spend_without_income", points: SUSPICION_WEIGHTS.spendWithoutIncome });
    } else {
      const ratio = spend / income;
      if (ratio > LOW_SUSPICION_MAX_SPEND_INCOME_RATIO) {
        factors.push({
          code: "spend_income_ratio",
          points: SUSPICION_WEIGHTS.spendAboveIncomeHigh,
        });
      } else if (ratio > NORMAL_MAX_SPEND_INCOME_RATIO) {
        factors.push({ code: "spend_income_ratio", points: SUSPICION_WEIGHTS.spendAboveIncome });
      }
    }
  }
  if (signals.banned) {
    factors.push({ code: "account_suspended", points: SUSPICION_WEIGHTS.accountSuspended });
  }
  if (!signals.emailVerified) {
    factors.push({ code: "email_unverified", points: SUSPICION_WEIGHTS.emailUnverified });
  }
  if (signals.accountCreatedAt) {
    const ageMs = now.getTime() - signals.accountCreatedAt.getTime();
    if (ageMs < NEW_ACCOUNT_MAX_AGE_DAYS * 24 * 60 * 60 * 1000) {
      factors.push({ code: "new_account", points: SUSPICION_WEIGHTS.newAccount });
    }
  }
  const score = Math.min(
    MAX_SUSPICION_SCORE,
    factors.reduce((sum, factor) => sum + factor.points, 0),
  );
  return { score, level: suspicionLevel(score), factors };
}

export function assertAdminActor(actor: AdminActor): void {
  if (actor.banned)
    throw new AdminServiceError<AdminPolicyErrorCode>(
      "ADMIN_ACTOR_BANNED",
      "Suspended accounts cannot administer users",
    );
  if (actor.role !== "admin")
    throw new AdminServiceError<AdminPolicyErrorCode>(
      "ADMIN_FORBIDDEN",
      "Administrator access is required",
    );
}

export function assertCanChangeRole(
  actor: AdminActor,
  target: AdminUser,
  role: AdminUserRole,
  adminCount: number,
): void {
  assertAdminActor(actor);
  if (actor.id === target.id && role !== "admin") {
    throw new AdminServiceError<AdminPolicyErrorCode>(
      "ADMIN_SELF_ACTION",
      "You cannot remove your own administrator role",
    );
  }
  if (target.role === "admin" && role !== "admin" && adminCount <= 1) {
    throw new AdminServiceError<AdminPolicyErrorCode>(
      "ADMIN_LAST_ADMIN",
      "The final administrator cannot be demoted",
    );
  }
}

export function assertCanChangeBan(actor: AdminActor, target: AdminUser): void {
  assertAdminActor(actor);
  if (actor.id === target.id) {
    throw new AdminServiceError<AdminPolicyErrorCode>(
      "ADMIN_SELF_ACTION",
      "You cannot change your own suspension state",
    );
  }
}
