"use client";
import * as React from "react";
import { useRouter } from "expo-router";
import { usePlatformI18n } from "@/lib/i18n";
import { dateFilterToIso, normalizeDateInput } from "./model";
import { useHistory, useWalletSessionState } from "./queries";
import { useWalletTranslations } from "./use-wallet-translations";

export function useTransactions() {
  const t = useWalletTranslations();
  const { locale } = usePlatformI18n();
  const router = useRouter();
  const session = useWalletSessionState();
  const [kind, setKind] = React.useState("");
  const [currency, setCurrency] = React.useState("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const fromIso = dateFilterToIso(from, "start");
  const toIso = dateFilterToIso(to, "end");
  const dateError =
    (from.trim() !== "" && !fromIso) || (to.trim() !== "" && !toIso)
      ? t("transactions.invalidDate")
      : null;
  const filters = React.useMemo(
    () => ({
      kind: kind || undefined,
      currency: currency || undefined,
      from: fromIso,
      to: toIso,
    }),
    [kind, currency, fromIso, toIso],
  );
  const history = useHistory(filters, 20);
  const items = React.useMemo(
    () => history.data?.pages.flatMap((page) => page.items) ?? [],
    [history.data],
  );
  const clearFilters = () => {
    setKind("");
    setCurrency("");
    setFrom("");
    setTo("");
  };

  return {
    t,
    locale,
    identity: { signedIn: session.signedIn, pending: session.isPending },
    filters: {
      kind,
      setKind,
      currency,
      setCurrency,
      from,
      setFrom: (value: string) => setFrom(normalizeDateInput(value)),
      to,
      setTo: (value: string) => setTo(normalizeDateInput(value)),
      dateError,
      hasActiveFilters: Boolean(kind || currency || from || to),
      clear: clearFilters,
    },
    history: {
      items,
      loading: history.isPending,
      fetchingMore: history.isFetchingNextPage,
      refreshing: history.isFetching && !history.isFetchingNextPage,
      loadError: history.error ? t("transactions.unavailable") : null,
      hasNextPage: history.hasNextPage ?? false,
      loadMore: () => {
        if (history.hasNextPage && !history.isFetchingNextPage) void history.fetchNextPage();
      },
      refresh: () => {
        void history.refetch();
      },
    },
    openTransaction: (transactionId: string) => {
      router.push(`/transactions/${transactionId}`);
    },
  };
}

export type TransactionsModel = ReturnType<typeof useTransactions>;
