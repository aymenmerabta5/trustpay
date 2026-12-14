"use client";
import * as React from "react";
import { useTranslations } from "next-intl";
import { useHistory, type HistoryFilters } from "./queries";

export function useTransactions() {
  const t = useTranslations("wallet");
  const [kind, setKind] = React.useState("");
  const [currency, setCurrency] = React.useState("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");

  const filters: HistoryFilters = React.useMemo(
    () => ({
      kind: kind || undefined,
      currency: currency || undefined,
      from: from || undefined,
      to: to || undefined,
    }),
    [kind, currency, from, to],
  );

  const history = useHistory(filters, 20);
  const items = React.useMemo(
    () => history.data?.pages.flatMap((page) => page.items) ?? [],
    [history.data],
  );

  return {
    kind,
    setKind,
    currency,
    setCurrency,
    from,
    setFrom,
    to,
    setTo,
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
  };
}

export type TransactionsModel = ReturnType<typeof useTransactions>;
