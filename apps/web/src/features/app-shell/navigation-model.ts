import {
  TRUSTPAY_ADMIN_NAVIGATION,
  TRUSTPAY_USER_NAVIGATION,
  type TrustpayNavLabel,
} from "@/features/trustpay-shell/routes";

export type WorkspaceDestination =
  | "/dashboard"
  | "/profile"
  | "/agent"
  | "/notifications"
  | "/settings"
  | "/admin/users"
  | "/risk"
  | "/wallet"
  | "/send"
  | "/request"
  | "/transactions"
  | "/pay"
  | "/merchant"
  | "/recurring"
  | "/disputes"
  | "/admin/fraud"
  | "/admin/risk-rules"
  | "/admin/disputes"
  | "/admin/lab"
  | "/admin/metrics"
  | "/admin/audit";

// `/risk` is a WorkspaceDestination but deliberately has no navigation entry:
// Mission Control is limited to staff roles holding `agent:read` and this model
// has no role filtering, so a sidebar link would be shown to customers who are
// then redirected away. The route guard in `app/risk/page.tsx` owns access; the
// page is reached by deep link (and from the admin hub) until role-aware
// navigation exists.

export const WORKSPACE_NAVIGATION = [
  { path: "/dashboard", label: "dashboard", match: "subtree" },
  { path: "/profile", label: "profile", match: "subtree" },
  { path: "/notifications", label: "notifications", match: "subtree" },
  { path: "/settings", label: "settings", match: "subtree" },
  { path: "/admin", label: "admin", match: "subtree" },
] as const;

/**
 * Workspace destinations that keep the workspace shell without a sidebar
 * entry. The agent is now reachable from the floating launcher on every page,
 * and `/agent` stays available from the user menu for the full-page view.
 */
export const WORKSPACE_UNLISTED_NAVIGATION = [
  { path: "/agent", label: "agent", match: "subtree" },
] as const;

export type WorkspaceSectionLabel =
  | (typeof WORKSPACE_NAVIGATION)[number]["label"]
  | (typeof WORKSPACE_UNLISTED_NAVIGATION)[number]["label"]
  | TrustpayNavLabel;

/**
 * TrustPay sections registered as workspace sections (Wave 1, A12): the app
 * shell shows the workspace sidebar/header on these routes instead of the
 * public layout. Labels are `trustpay.nav.*` keys (the sidebar links already
 * render from the same `trustpay-shell` route model); base sections keep
 * their `header.*` labels above.
 */
export const TRUSTPAY_WORKSPACE_SECTIONS: readonly { path: string; label: TrustpayNavLabel }[] = [
  ...TRUSTPAY_USER_NAVIGATION.map((entry) => ({ path: entry.href, label: entry.label })),
  ...TRUSTPAY_ADMIN_NAVIGATION.map((entry) => ({ path: entry.href, label: entry.label })),
] as const;

const TRUSTPAY_SECTION_LABELS: ReadonlySet<string> = new Set(
  TRUSTPAY_WORKSPACE_SECTIONS.map((entry) => entry.label),
);

export function isTrustpaySectionLabel(label: WorkspaceSectionLabel): label is TrustpayNavLabel {
  return TRUSTPAY_SECTION_LABELS.has(label);
}

export function isCurrentPath(
  pathname: string,
  destination: string,
  match: "exact" | "subtree",
): boolean {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  return (
    normalized === destination || (match === "subtree" && normalized.startsWith(destination + "/"))
  );
}

function isTrustpayCurrentPath(pathname: string, href: string): boolean {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  return normalized === href || normalized.startsWith(`${href}/`);
}

// Register custom protected routes above; unknown routes retain the public layout.
// TrustPay sections match first (exact subtree per route) so `/admin/users`
// keeps its base `admin` section instead of matching an `/admin/*` TrustPay row.
export function workspaceSection(pathname: string): WorkspaceSectionLabel | undefined {
  const trustpay = TRUSTPAY_WORKSPACE_SECTIONS.find((entry) =>
    isTrustpayCurrentPath(pathname, entry.path),
  );
  if (trustpay) return trustpay.label;
  return [...WORKSPACE_NAVIGATION, ...WORKSPACE_UNLISTED_NAVIGATION].find((entry) =>
    isCurrentPath(pathname, entry.path, entry.match),
  )?.label;
}
