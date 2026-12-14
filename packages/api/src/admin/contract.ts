import { oc } from "@orpc/contract";
import {
  getMetricsInputSchema,
  getMetricsOutputSchema,
  adminOverviewInputSchema,
  adminOverviewOutputSchema,
  listAuditLogsInputSchema,
  listAuditLogsOutputSchema,
  freezeWalletInputSchema,
  freezeWalletOutputSchema,
  unfreezeWalletInputSchema,
  unfreezeWalletOutputSchema,
  listUsersRiskInputSchema,
  listUsersRiskOutputSchema,
} from "./schemas";

const adminContractErrors = {
  UNAUTHORIZED: { message: "Authentication is required" },
  FORBIDDEN: { message: "The operation is not permitted" },
  NOT_FOUND: { message: "The resource was not found" },
  BAD_REQUEST: { message: "The request is invalid" },
  CONFLICT: { message: "The request conflicts with current state" },
  NOT_IMPLEMENTED: { message: "Reserved for Wave 1 implementation" },
  INTERNAL_SERVER_ERROR: { message: "The operation could not be committed" },
} as const;

export const paymentsAdminContract = {
  getMetrics: oc
    .route({ method: "GET", path: "/payments/admin/metrics" })
    .errors(adminContractErrors)
    .input(getMetricsInputSchema)
    .output(getMetricsOutputSchema),
  /** Additive (A12): chart-ready operations overview for the admin dashboard. */
  getOverview: oc
    .route({ method: "GET", path: "/payments/admin/overview" })
    .errors(adminContractErrors)
    .input(adminOverviewInputSchema)
    .output(adminOverviewOutputSchema),
  listAuditLogs: oc
    .route({ method: "GET", path: "/payments/admin/audit-logs" })
    .errors(adminContractErrors)
    .input(listAuditLogsInputSchema)
    .output(listAuditLogsOutputSchema),
  freezeWallet: oc
    .route({ method: "POST", path: "/payments/admin/wallets/{walletId}/freeze" })
    .errors(adminContractErrors)
    .input(freezeWalletInputSchema)
    .output(freezeWalletOutputSchema),
  unfreezeWallet: oc
    .route({ method: "POST", path: "/payments/admin/wallets/{walletId}/unfreeze" })
    .errors(adminContractErrors)
    .input(unfreezeWalletInputSchema)
    .output(unfreezeWalletOutputSchema),
  listUsersRisk: oc
    .route({ method: "GET", path: "/payments/admin/risk/users" })
    .errors(adminContractErrors)
    .input(listUsersRiskInputSchema)
    .output(listUsersRiskOutputSchema),
};
