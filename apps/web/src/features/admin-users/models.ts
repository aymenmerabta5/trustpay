import { exponentForCurrency } from "@repo/kernel";
import type { AdminUsersMessageKey } from "./translations";
import type { AdminUsersFilters, AdminUserRiskLevel, AdminUserSuspicionFactorCode } from "./types";

/** Whether any admin user filter narrows the directory. */
export function hasActiveAdminUserFilters(filters: AdminUsersFilters): boolean {
  return Boolean(filters.search || filters.role || filters.status || filters.riskLevel);
}

/** Formats DZD minor units (centimes) for the active locale. */
export function formatDzdMinor(amountMinor: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency: "DZD" }).format(
    amountMinor / 10 ** exponentForCurrency("DZD"),
  );
}

/** Monthly spending as a share of income, or null when no income is declared. */
export function spendToIncomeRatio(incomeMinor: number, monthlySpendMinor: number): number | null {
  if (incomeMinor <= 0) return null;
  return monthlySpendMinor / incomeMinor;
}

export const RISK_LEVEL_BADGE_VARIANTS: Record<
  AdminUserRiskLevel,
  "outline" | "secondary" | "destructive"
> = {
  normal: "outline",
  low_suspicion: "secondary",
  high_suspicion: "destructive",
};

export const RISK_LEVEL_DOT_CLASSES: Record<AdminUserRiskLevel, string> = {
  normal: "bg-success",
  low_suspicion: "bg-warning",
  high_suspicion: "bg-destructive",
};

export const SUSPICION_FACTOR_MESSAGE_KEYS: Record<
  AdminUserSuspicionFactorCode,
  AdminUsersMessageKey
> = {
  spend_income_ratio: "about.factorSpendIncomeRatio",
  spend_without_income: "about.factorSpendWithoutIncome",
  account_suspended: "about.factorAccountSuspended",
  email_unverified: "about.factorEmailUnverified",
  new_account: "about.factorNewAccount",
};

/** Fill colour of the suspicion meter, matching the risk band. */
export const SUSPICION_METER_CLASSES: Record<AdminUserRiskLevel, string> = {
  normal: "bg-success",
  low_suspicion: "bg-warning",
  high_suspicion: "bg-destructive",
};

/** Clamps a server-provided score into the meter's 0-100 range. */
export function clampSuspicionScore(score: number): number {
  if (!Number.isFinite(score)) return 0;
  return Math.min(100, Math.max(0, Math.round(score)));
}

/** Two-letter monogram for the account avatar, falling back to the email. */
export function userInitials(name: string | null, email: string): string {
  const source = name?.trim() || email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "?";
  const second = parts.length > 1 ? (parts[1]?.[0] ?? "") : "";
  return (first + second).toUpperCase();
}
