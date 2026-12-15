"use client";
import * as React from "react";
import { Share } from "react-native";
import { useRouter } from "expo-router";
import { useCopy } from "@/hooks/use-copy";
import { usePlatformI18n } from "@/lib/i18n";
import { formatWalletAmount, historyKindLabelKey } from "./model";
import { useTransactionDetail, useWalletSessionState } from "./queries";
import { useWalletTranslations } from "./use-wallet-translations";

export function useTransactionDetailModel(transactionId: string) {
  const t = useWalletTranslations();
  const { locale } = usePlatformI18n();
  const router = useRouter();
  const session = useWalletSessionState();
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

  const shareReceipt = React.useCallback(() => {
    const detail = query.data;
    if (!detail) return;
    const label = t(historyKindLabelKey(detail.kind));
    const amount = formatWalletAmount(detail.ownAmountMinor, detail.currency, locale);
    void Share.share({ message: `${label} · ${amount}\n${detail.transactionId}` }).catch(
      () => undefined,
    );
  }, [query.data, locale, t]);

  const invalidId = transactionId.length === 0;

  return {
    t,
    locale,
    identity: { signedIn: session.signedIn, pending: session.isPending },
    detail: query.data,
    loading: !invalidId && query.isPending,
    refreshing: query.isFetching && !query.isPending,
    loadError: invalidId || Boolean(query.error),
    copiedField,
    copyField,
    shareReceipt,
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
