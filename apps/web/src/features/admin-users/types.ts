import type {
  AdminUserRiskLevel,
  AdminUserRole,
  AdminUserStatus,
  AdminUsersFilterInput,
  CreateAdminUserInput,
} from "./schema";

export { ADMIN_USER_RISK_LEVELS, ADMIN_USER_STATUSES } from "./schema";
export type { AdminUserRiskLevel, AdminUserStatus } from "./schema";

export const ADMIN_USER_SUSPICION_FACTORS = [
  "spend_income_ratio",
  "spend_without_income",
  "account_suspended",
  "email_unverified",
  "new_account",
] as const;
export type AdminUserSuspicionFactorCode = (typeof ADMIN_USER_SUSPICION_FACTORS)[number];

export interface AdminUserSuspicionFactor {
  code: AdminUserSuspicionFactorCode;
  points: number;
}

export interface AdminUserSuspicion {
  score: number;
  level: AdminUserRiskLevel;
  factors: AdminUserSuspicionFactor[];
}

export interface AdminUser {
  id: string;
  identityId: string | null;
  name: string | null;
  email: string;
  role: AdminUserRole;
  banned: boolean;
  incomeMinor: number;
  monthlySpendMinor: number;
  riskLevel: AdminUserRiskLevel;
  suspicion: AdminUserSuspicion;
}

export interface AdminUsersFilters {
  search: string;
  role?: AdminUserRole;
  status?: AdminUserStatus;
  riskLevel?: AdminUserRiskLevel;
  page: number;
  limit: number;
}

export const DEFAULT_ADMIN_USERS_FILTERS: AdminUsersFilters = {
  search: "",
  page: 1,
  limit: 20,
};

export interface AdminUsersResult {
  users: AdminUser[];
  total: number;
}

export interface AdminUsersQueryState {
  data: AdminUsersResult | undefined;
  error: unknown;
  isFetching: boolean;
  isPending: boolean;
  hasMore: boolean;
  totalIsExact: boolean;
  requestPage?: (page: number) => void;
  retry?: () => Promise<void>;
}

export type AdminUsersInitialData = AdminUsersResult;

export type { AdminUserRole, AdminUsersFilterInput, CreateAdminUserInput };
