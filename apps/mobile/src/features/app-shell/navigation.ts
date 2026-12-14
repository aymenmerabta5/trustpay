import type { Href } from "expo-router";

/**
 * Pure TrustPay entry model for the mobile header navigation (Wave 1, A12).
 *
 * Mobile has no tab bar: the flat Stack in `src/components/providers.tsx`
 * plus the horizontally scrollable header links in `header.tsx` are the
 * navigation surface. These entries reference the agreed slice-owned routes
 * (A02 profile, A03 wallet/transactions, A04 send/request); slice agents
 * create those `app/<route>.tsx` files in their own branches — this file
 * intentionally creates no route files for them (see handoff).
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
