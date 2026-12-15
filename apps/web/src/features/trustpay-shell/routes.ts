/**
 * Pure route model for the TrustPay Wave 0 shells.
 *
 * Each entry is a placeholder route owned by this feature in Wave 0. A slice
 * agent replaces the placeholder screen (and eventually this feature folder)
 * with its real feature; the route file under `src/app/...` simply delegates
 * to `placeholder-screen.tsx` today. Label keys are `trustpay.nav.*` keys in
 * the base catalogs; per-route copy lives in the `trustpayShell` fragment
 * namespace (`i18n/{en,fr,ar}.json` in this folder).
 */

export type TrustpayShellRoute =
  | "wallet"
  | "send"
  | "request"
  | "transactions"
  | "transactionDetail"
  | "pay"
  | "payToken"
  | "merchant"
  | "recurring"
  | "disputes"
  | "disputeDetail"
  | "requestToken"
  | "adminFraud"
  | "adminRiskRules"
  | "adminDisputes"
  | "adminLab"
  | "adminMetrics"
  | "adminAudit";

/**
 * Staff Mission Control route (plan §4.2). It is intentionally absent from the
 * navigation arrays below: `/risk` is guarded by `agent:read` (analyst,
 * auditor, admin, superAdmin) and this pure route model has no role filtering,
 * so a visible link would advertise a staff-only destination to customers.
 */
export const RISK_CONTROL_ROUTE = "/risk" as const;

export type TrustpayNavLabel =
  | "wallet"
  | "send"
  | "request"
  | "transactions"
  | "pay"
  | "merchant"
  | "recurring"
  | "disputes"
  | "fraud"
  | "riskRules"
  | "adminDisputes"
  | "lab"
  | "metrics"
  | "audit";

export interface TrustpayNavigationEntry {
  /** Stable id, also the placeholder-screen route key where applicable. */
  id: string;
  href: string;
  /** Key under the `trustpay.nav` namespace. */
  label: TrustpayNavLabel;
  section: "user" | "admin";
}

export const TRUSTPAY_USER_NAVIGATION: readonly TrustpayNavigationEntry[] = [
  { id: "wallet", href: "/wallet", label: "wallet", section: "user" },
  { id: "send", href: "/send", label: "send", section: "user" },
  { id: "request", href: "/request", label: "request", section: "user" },
  { id: "transactions", href: "/transactions", label: "transactions", section: "user" },
  { id: "pay", href: "/pay", label: "pay", section: "user" },
  { id: "merchant", href: "/merchant", label: "merchant", section: "user" },
  { id: "recurring", href: "/recurring", label: "recurring", section: "user" },
  { id: "disputes", href: "/disputes", label: "disputes", section: "user" },
] as const;

export const TRUSTPAY_ADMIN_NAVIGATION: readonly TrustpayNavigationEntry[] = [
  { id: "adminFraud", href: "/admin/fraud", label: "fraud", section: "admin" },
  { id: "adminRiskRules", href: "/admin/risk-rules", label: "riskRules", section: "admin" },
  { id: "adminDisputes", href: "/admin/disputes", label: "adminDisputes", section: "admin" },
  { id: "adminLab", href: "/admin/lab", label: "lab", section: "admin" },
  { id: "adminMetrics", href: "/admin/metrics", label: "metrics", section: "admin" },
  { id: "adminAudit", href: "/admin/audit", label: "audit", section: "admin" },
] as const;
