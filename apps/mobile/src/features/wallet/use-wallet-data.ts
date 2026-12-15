"use client";
import * as React from "react";
import { useBankAccounts, useHistory, useWalletHolds, useWalletSummary } from "./queries";

/**
 * Wallet read models: balances, bank accounts, active holds and the latest
 * ledger entries, plus the aggregate loading state shared by the workspace.
 */
export function useWalletData() {
  const summary = useWalletSummary();
  const bank = useBankAccounts();
  const holds = useWalletHolds();
  const recent = useHistory({}, 10);
  const recentEntries = React.useMemo(
    () => recent.data?.pages.flatMap((page) => page.items) ?? [],
    [recent.data],
  );

  return {
    balances: {
      summary: summary.data,
      loading: summary.isPending,
      error: Boolean(summary.error),
    },
    bank: {
      accounts: bank.data ?? [],
      loading: bank.isPending,
      error: Boolean(bank.error),
    },
    holds: {
      items: holds.data ?? [],
      loading: holds.isPending,
      error: Boolean(holds.error),
    },
    recent: {
      entries: recentEntries,
      loading: recent.isPending,
      error: Boolean(recent.error),
    },
    refreshing: summary.isFetching || bank.isFetching || holds.isFetching || recent.isFetching,
    loadError: Boolean(summary.error || bank.error),
  };
}

export type WalletDataModel = ReturnType<typeof useWalletData>;
