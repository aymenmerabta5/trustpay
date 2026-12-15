"use client";

import * as React from "react";
import { useMyRecurring } from "@/features/lifecycle/queries";
import { useSecurityCenterQuery } from "@/features/profiles/queries";
import { useHistory, useWalletActivity, useWalletSummary } from "@/features/wallet/queries";
import { upcomingRecurring } from "./model";
import { useDashboardIdentity } from "./queries";
import type { DashboardUser } from "./types";

const DASHBOARD_ACTIVITY_DAYS = 30;
const DASHBOARD_HISTORY_SIZE = 6;

/** Dashboard composition model: identity, balances, activity and upcoming money. */
export function useDashboardHome(initialUser?: DashboardUser) {
  const identity = useDashboardIdentity(initialUser);
  const [selectedCurrency, setSelectedCurrency] = React.useState<string | undefined>(undefined);
  const summary = useWalletSummary();
  const wallets = summary.data?.wallets ?? [];
  const selectedWallet =
    wallets.find((wallet) => wallet.currency === selectedCurrency) ?? wallets[0];
  const activityCurrency = selectedWallet?.currency ?? "DZD";
  const activity = useWalletActivity(DASHBOARD_ACTIVITY_DAYS, activityCurrency);
  const history = useHistory({ currency: activityCurrency }, DASHBOARD_HISTORY_SIZE);
  const recurring = useMyRecurring();
  const security = useSecurityCenterQuery();

  const entries = history.data?.pages.flatMap((page) => page.items).slice(0, 6) ?? [];
  const role = typeof identity.user?.role === "string" ? identity.user.role : "";
  const isAdmin = role === "admin" || role === "superAdmin";
  const summaryError = summary.isError;
  const historyError = history.isError;
  const activityError = activity.isError;
  const recurringError = recurring.isError;
  const securityError = security.isError;
  const loadError =
    Boolean(identity.error) ||
    summaryError ||
    historyError ||
    activityError ||
    recurringError ||
    securityError;

  return {
    user: identity.user,
    identityPending: identity.pending,
    isAdmin,
    wallets,
    selectedCurrency: activityCurrency,
    setSelectedCurrency,
    summaryPending: summary.isPending,
    summaryError,
    entries,
    historyPending: history.isPending,
    historyError,
    activity: activity.data,
    activityPending: activity.isPending,
    activityError,
    upcoming: upcomingRecurring(recurring.data ?? []),
    upcomingPending: recurring.isPending,
    upcomingError: recurringError,
    security: {
      twoFactorEnabled: security.data?.twoFactorEnabled === true,
      activeSessions: security.data?.sessions.length ?? 0,
      pending: security.isPending,
      unavailable: securityError,
    },
    loadError,
    refresh: async () => {
      await Promise.all([
        summary.refetch(),
        activity.refetch(),
        history.refetch(),
        recurring.refetch(),
        security.refetch(),
      ]);
    },
  };
}

export type DashboardHomeModel = ReturnType<typeof useDashboardHome>;
