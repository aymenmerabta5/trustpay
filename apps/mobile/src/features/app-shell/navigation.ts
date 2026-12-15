import type { Href } from "expo-router";
import type { TranslationKey } from "@/lib/i18n-model";

/**
 * Pure TrustPay entry model for the mobile header navigation (Wave 1, A12).
 *
 * Mobile has no tab bar: the flat Stack in `src/components/providers.tsx`
 * plus the navigation menu in `header.tsx` are the navigation surface. These
 * entries reference the agreed slice-owned routes (A02 profile, A03
 * wallet/transactions, A04 send/request); slice agents create those
 * `app/<route>.tsx` files in their own branches — this file intentionally
 * creates no route files for them (see handoff).
 *
 * `labelKey` values are `trustpay.nav.*` keys from the base mobile catalog,
 * except `profile`, which uses the existing `header.profile` key.
 */

export type TrustpayMobileNavigationEntry =
  | {
      id: "wallet" | "send" | "request" | "transactions" | "merchant" | "recurring" | "disputes";
      href: Href;
      /** Key under the `trustpay.nav` namespace. */
      labelKey:
        | "wallet"
        | "send"
        | "request"
        | "transactions"
        | "merchant"
        | "recurring"
        | "disputes";
    }
  | {
      id: "profile";
      href: Href;
      /** Key under the `header` namespace (no `trustpay.nav.profile` exists). */
      labelKey: "profile";
    };

export const TRUSTPAY_MOBILE_NAVIGATION: readonly TrustpayMobileNavigationEntry[] = [
  { id: "wallet", href: "/wallet", labelKey: "wallet" },
  { id: "send", href: "/send", labelKey: "send" },
  { id: "request", href: "/request", labelKey: "request" },
  // "Activity" tab per the Wave 1 brief maps to the A03 transactions route.
  { id: "transactions", href: "/transactions", labelKey: "transactions" },
  { id: "profile", href: "/profile", labelKey: "profile" },
] as const;

/**
 * Full mobile information architecture, mirroring the web workspace sidebar:
 * base workspace destinations, the TrustPay user area, the admin hub, and
 * account surfaces that web keeps under `/settings` or its header menus.
 */
export type ShellNavigationGroup = "workspace" | "trustpay" | "admin" | "account";

export interface ShellNavigationDestination {
  id: string;
  href: Href;
  /** Fully-qualified catalog key, e.g. `header.dashboard`. */
  labelKey: TranslationKey;
  group: ShellNavigationGroup;
}

export const SHELL_NAVIGATION_GROUPS: readonly ShellNavigationGroup[] = [
  "workspace",
  "trustpay",
  "admin",
  "account",
] as const;

export const SHELL_NAVIGATION_GROUP_LABELS: Readonly<Record<ShellNavigationGroup, TranslationKey>> =
  {
    workspace: "header.workspace",
    trustpay: "trustpay.nav.section",
    admin: "header.admin",
    account: "appShell.menu.account",
  };

export const SHELL_NAVIGATION: readonly ShellNavigationDestination[] = [
  { id: "dashboard", href: "/dashboard", labelKey: "header.dashboard", group: "workspace" },
  { id: "profile", href: "/profile", labelKey: "header.profile", group: "workspace" },
  { id: "agent", href: "/agent", labelKey: "header.agent", group: "workspace" },
  {
    id: "notifications",
    href: "/notifications",
    labelKey: "header.notifications",
    group: "workspace",
  },
  { id: "settings", href: "/settings", labelKey: "header.settings", group: "workspace" },

  { id: "wallet", href: "/wallet", labelKey: "trustpay.nav.wallet", group: "trustpay" },
  { id: "send", href: "/send", labelKey: "trustpay.nav.send", group: "trustpay" },
  { id: "request", href: "/request", labelKey: "trustpay.nav.request", group: "trustpay" },
  {
    id: "transactions",
    href: "/transactions",
    labelKey: "trustpay.nav.transactions",
    group: "trustpay",
  },
  { id: "pay", href: "/pay", labelKey: "trustpay.nav.pay", group: "trustpay" },
  { id: "merchant", href: "/merchant", labelKey: "trustpay.nav.merchant", group: "trustpay" },
  { id: "recurring", href: "/recurring", labelKey: "trustpay.nav.recurring", group: "trustpay" },
  { id: "disputes", href: "/disputes", labelKey: "trustpay.nav.disputes", group: "trustpay" },

  // The admin hub route renders every web `/admin/*` section as a tab.
  { id: "admin", href: "/admin", labelKey: "header.admin", group: "admin" },

  { id: "workspace", href: "/workspace", labelKey: "navigation.workspace", group: "account" },
  {
    id: "contacts",
    href: "/contacts",
    labelKey: "appShell.routes.contacts",
    group: "account",
  },
  {
    id: "developer",
    href: "/settings/developer" as Href,
    labelKey: "developer.title",
    group: "account",
  },
  {
    id: "statements",
    href: "/settings/statements" as Href,
    labelKey: "developer.statements.title",
    group: "account",
  },
] as const;

export function shellNavigationForGroup(
  group: ShellNavigationGroup,
): readonly ShellNavigationDestination[] {
  return SHELL_NAVIGATION.filter((destination) => destination.group === group);
}

/**
 * Groups the drawer may show for the current identity: nothing while signed
 * out, and the admin hub only when the application profile grants it.
 */
export function visibleShellNavigationGroups(options: {
  isAuthed: boolean;
  isAdmin: boolean;
}): readonly ShellNavigationGroup[] {
  if (!options.isAuthed) return [];
  return SHELL_NAVIGATION_GROUPS.filter((group) => group !== "admin" || options.isAdmin);
}

/** Normalize a route pathname the same way for matching and display. */
export function normalizeShellPath(pathname: string): string {
  const normalized = pathname.replace(/\/+$/, "");
  return normalized === "" ? "/" : normalized;
}

/** The path portion of an Expo Router href (string or `{ pathname }` object). */
export function shellHrefPath(href: Href): string {
  return typeof href === "string" ? href : href.pathname;
}

/**
 * Primary bottom-bar destinations. They mirror the first-level workspace
 * surfaces users reach most often; everything else lives in the menu.
 */
export interface ShellPrimaryTab {
  id: "dashboard" | "wallet" | "pay" | "transactions" | "settings";
  href: Href;
  labelKey: TranslationKey;
}

export const SHELL_PRIMARY_TABS: readonly ShellPrimaryTab[] = [
  { id: "dashboard", href: "/dashboard", labelKey: "header.dashboard" },
  { id: "wallet", href: "/wallet", labelKey: "trustpay.nav.wallet" },
  { id: "pay", href: "/pay", labelKey: "trustpay.nav.pay" },
  { id: "transactions", href: "/transactions", labelKey: "trustpay.nav.transactions" },
  { id: "settings", href: "/settings", labelKey: "header.settings" },
] as const;

/** The bottom bar only appears on its own root screens, never on pushed detail screens. */
export function isShellPrimaryTabPath(pathname: string): boolean {
  const normalized = normalizeShellPath(pathname);
  return SHELL_PRIMARY_TABS.some((tab) => normalized === shellHrefPath(tab.href));
}

/** True for `base` itself and every descendant (`/wallet`, `/wallet/123`). */
export function matchesShellPath(pathname: string, base: string): boolean {
  const normalized = normalizeShellPath(pathname);
  const normalizedBase = normalizeShellPath(base);
  if (normalizedBase === "/") return normalized === "/";
  return normalized === normalizedBase || normalized.startsWith(`${normalizedBase}/`);
}

/**
 * Top-level destinations (one path segment). Nested screens get a back
 * affordance even when they were opened from a cold deep link.
 */
export function isShellRootPath(pathname: string): boolean {
  const normalized = normalizeShellPath(pathname);
  return normalized === "/" || normalized.slice(1).split("/").length === 1;
}

export type ShellBackAction = "history" | "home" | null;

/**
 * Native back policy: prefer real history, fall back to the workspace home
 * for deep-linked nested screens, and show nothing at a root destination.
 */
export function shellBackAction(pathname: string, canGoBack: boolean): ShellBackAction {
  if (canGoBack) return "history";
  return isShellRootPath(pathname) ? null : "home";
}

const SHELL_ROUTE_TITLES: readonly { prefix: string; titleKey: TranslationKey }[] = [
  { prefix: "/settings/developer", titleKey: "developer.title" },
  { prefix: "/settings/statements", titleKey: "developer.statements.title" },
  { prefix: "/contacts", titleKey: "appShell.routes.contacts" },
  { prefix: "/pay/scan", titleKey: "appShell.routes.scan" },
  { prefix: "/pay", titleKey: "trustpay.nav.pay" },
  { prefix: "/request", titleKey: "trustpay.nav.request" },
  { prefix: "/transactions", titleKey: "trustpay.nav.transactions" },
  { prefix: "/disputes", titleKey: "trustpay.nav.disputes" },
  { prefix: "/invoices", titleKey: "appShell.routes.invoice" },
  { prefix: "/merchant", titleKey: "trustpay.nav.merchant" },
  { prefix: "/recurring", titleKey: "trustpay.nav.recurring" },
  { prefix: "/wallet", titleKey: "trustpay.nav.wallet" },
  { prefix: "/send", titleKey: "trustpay.nav.send" },
  { prefix: "/profile", titleKey: "header.profile" },
  { prefix: "/agent", titleKey: "header.agent" },
  { prefix: "/notifications", titleKey: "header.notifications" },
  { prefix: "/workspace", titleKey: "navigation.workspace" },
  { prefix: "/settings", titleKey: "header.settings" },
  { prefix: "/admin", titleKey: "header.admin" },
  { prefix: "/dashboard", titleKey: "header.dashboard" },
  { prefix: "/2fa", titleKey: "navigation.twoFactor" },
  { prefix: "/maintenance", titleKey: "errors.maintenance.title" },
  { prefix: "/auth", titleKey: "navigation.signIn" },
] as const;

/** Localized header title for the current route (detail routes inherit their section). */
export function shellRouteTitleKey(pathname: string): TranslationKey {
  const normalized = normalizeShellPath(pathname);
  if (normalized === "/") return "trustpay.appName";
  return (
    SHELL_ROUTE_TITLES.find((entry) => matchesShellPath(normalized, entry.prefix))?.titleKey ??
    "errors.notFound.title"
  );
}
