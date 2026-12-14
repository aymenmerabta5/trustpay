"use client";
import * as React from "react";
import { useRouter } from "expo-router";
import { useCopy } from "@/hooks/use-copy";
import { usePlatformI18n } from "@/lib/i18n";
import { useTransactionDetail } from "./queries";
import { useWalletTranslations } from "./use-wallet-translations";

export function useTransactionDetailModel(transactionId: string) {
  const t = useWalletTranslations();
  const { locale } = usePlatformI18n();
  const router = useRouter();
  const query = useTransactionDetail(transactionId);
  const { copy } = useCopy();
  const [copiedField, setCopiedField] = React.useState<string | null>(null);
  const copiedTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    [],
  );

  const copyField = React.useCallback(
    (field: string, value: string) => {
      void copy(value).then((ok) => {
        if (!ok) return;
        setCopiedField(field);
        if (copiedTimer.current) clearTimeout(copiedTimer.current);
        copiedTimer.current = setTimeout(() => setCopiedField(null), 2000);
      });
    },
    [copy],
  );

  const invalidId = transactionId.length === 0;

  return {
    t,
    locale,
    detail: query.data,
    loading: !invalidId && query.isPending,
    refreshing: query.isFetching && !query.isPending,
    loadError: invalidId || Boolean(query.error),
    copiedField,
    copyField,
    refresh: () => {
      void query.refetch();
    },
    goBack: () => {
      if (router.canGoBack()) router.back();
      else router.push("/transactions");
    },
  };
}

export type TransactionDetailModel = ReturnType<typeof useTransactionDetailModel>;
