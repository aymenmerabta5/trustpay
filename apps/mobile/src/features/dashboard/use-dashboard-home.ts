import * as React from "react";
import { useRouter } from "expo-router";
import { useTranslations, usePlatformI18n } from "@/lib/i18n";
import { useHistory, useWalletSummary } from "@/features/wallet/queries";
import { authUserRole, chunkActivity, isAdminRole, type DashboardRange } from "./model";
import { useDashboardActivity, useDashboardIdentity } from "./queries";
import { useDashboardTranslations } from "./use-dashboard-translations";

/**
 * Dashboard composition model: identity, balances, activity chart and recent
 * ledger entries, plus the navigation callbacks the native screen renders.
 */
export function useDashboardHome() {
  const t = useDashboardTranslations();
  const dashboardT = useTranslations("dashboard");
  const { locale } = usePlatformI18n();
  const router = useRouter();
  const identity = useDashboardIdentity();
  const [range, setRangeState] = React.useState<DashboardRange>(30);
  const [selectedChunkKey, setSelectedChunkKey] = React.useState<string | null>(null);
  const [selectedCurrency, setSelectedCurrencyState] = React.useState<string | undefined>(
    undefined,
  );

  const summary = useWalletSummary();
  const currencies = React.useMemo(
    () => [...new Set(summary.data?.wallets.map((wallet) => wallet.currency) ?? [])],
    [summary.data],
  );
  const primaryCurrency =
    selectedCurrency && currencies.includes(selectedCurrency) ? selectedCurrency : currencies[0];
  const activity = useDashboardActivity(range, primaryCurrency);
  const history = useHistory({}, 6);

  const entries = React.useMemo(
    () => history.data?.pages.flatMap((page) => page.items).slice(0, 6) ?? [],
    [history.data],
  );
  const chunks = React.useMemo(() => chunkActivity(activity.data?.buckets ?? []), [activity.data]);
  const selectedChunk = React.useMemo(
    () => chunks.find((chunk) => chunk.key === selectedChunkKey) ?? null,
    [chunks, selectedChunkKey],
  );

  const role = authUserRole(identity.user);
  const isAdmin = isAdminRole(role);
  const refreshing =
    (summary.isFetching || activity.isFetching || history.isFetching) &&
    !(summary.isPending || activity.isPending || history.isPending);

  return {
    t,
    locale,
    identity: {
      user: identity.user,
      pending: identity.isPending,
      error: identity.error,
      role,
      roleLabel: isAdmin ? dashboardT("identity.roleAdmin") : dashboardT("identity.roleUser"),
      isAdmin,
    },
    activity: {
      data: activity.data,
      pending: activity.isPending,
      error: Boolean(activity.error),
      currency: activity.data?.currency ?? primaryCurrency ?? "DZD",
      selectedCurrency: primaryCurrency ?? "DZD",
      currencies,
      range,
      chunks,
      selectedChunk,
      setRange: (nextRange: DashboardRange) => {
        setSelectedChunkKey(null);
        setRangeState(nextRange);
      },
      setCurrency: (currency: string) => {
        setSelectedChunkKey(null);
        setSelectedCurrencyState(currency);
      },
      selectChunk: (key: string) =>
        setSelectedChunkKey((current) => (current === key ? null : key)),
    },
    summary: { data: summary.data, pending: summary.isPending, error: Boolean(summary.error) },
    history: { entries, pending: history.isPending, error: Boolean(history.error) },
    refreshing,
    refresh: () => {
      void Promise.all([summary.refetch(), activity.refetch(), history.refetch()]);
    },
    navigation: {
      openSend: () => router.push("/send"),
      openRequest: () => router.push("/request"),
      openWallet: () => router.push("/wallet"),
      openTransactions: () => router.push("/transactions"),
      openDisputes: () => router.push("/disputes"),
      openSettings: () => router.push("/settings"),
      openAdmin: () => router.push("/admin"),
      openNotifications: () => router.push("/notifications"),
      openAgent: () => router.push("/agent"),
      openTransaction: (transactionId: string) => router.push(`/transactions/${transactionId}`),
    },
  };
}

export type DashboardHomeModel = ReturnType<typeof useDashboardHome>;
