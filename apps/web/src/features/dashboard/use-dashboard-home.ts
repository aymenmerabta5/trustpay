"use client";

import * as React from "react";
import { useDashboardIdentity } from "./queries";
import { useHistory, useWalletActivity, useWalletSummary } from "@/features/wallet/queries";
import type { DashboardUser } from "./types";
import type { DashboardRange } from "./model";

/** Dashboard composition model: identity, balances, activity and recent history. */
export function useDashboardHome(initialUser?: DashboardUser) {
  const identity = useDashboardIdentity(initialUser);
  const [range, setRange] = React.useState<DashboardRange>(30);
  const [selectedCurrency, setSelectedCurrency] = React.useState<string | undefined>(undefined);
  const summary = useWalletSummary();
  const currencies = summary.data?.wallets.map((wallet) => wallet.currency) ?? [];
  const activityCurrency = selectedCurrency ?? currencies[0];
  const activity = useWalletActivity(range, activityCurrency);
  const history = useHistory({}, 6);
  const entries = history.data?.pages.flatMap((page) => page.items).slice(0, 6) ?? [];
  const role = typeof identity.user?.role === "string" ? identity.user.role : "";
  const isAdmin = role === "admin" || role === "superAdmin";

  return {
    user: identity.user,
    identityPending: identity.pending,
    identityError: identity.error,
    isAdmin,
    range,
    setRange,
    summary: summary.data,
    summaryPending: summary.isPending,
    currencies,
    activity: activity.data,
    activityPending: activity.isPending,
    activityCurrency: activity.data?.currency ?? activityCurrency ?? "USD",
    setActivityCurrency: setSelectedCurrency,
    entries,
    historyPending: history.isPending,
    refresh: async () => {
      await Promise.all([summary.refetch(), activity.refetch(), history.refetch()]);
    },
  };
}

export type DashboardHomeModel = ReturnType<typeof useDashboardHome>;
