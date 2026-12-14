"use client";
import * as React from "react";
import { useRouter } from "expo-router";
import { usePlatformI18n } from "@/lib/i18n";
import { useHistory } from "./queries";
import { useWalletTranslations } from "./use-wallet-translations";

export function useTransactions() {
  const t = useWalletTranslations();
  const { locale } = usePlatformI18n();
  const router = useRouter();
  const [kind, setKind] = React.useState("");
  const [currency, setCurrency] = React.useState("");
  const history = useHistory({ kind: kind || undefined, currency: currency || undefined }, 20);
  const items = React.useMemo(
    () => history.data?.pages.flatMap((page) => page.items) ?? [],
    [history.data],
  );

  return {
    t,
    locale,
    kind,
    setKind,
    currency,
    setCurrency,
    items,
    loading: history.isPending,
    fetchingMore: history.isFetchingNextPage,
    refreshing: history.isFetching && !history.isFetchingNextPage,
    loadError: history.error ? t("transactions.unavailable") : null,
    hasNextPage: history.hasNextPage ?? false,
    loadMore: () => {
      void history.fetchNextPage();
    },
    refresh: () => {
      void history.refetch();
    },
    openTransaction: (transactionId: string) => {
      router.push(`/transactions/${transactionId}`);
    },
  };
}

export type TransactionsModel = ReturnType<typeof useTransactions>;
