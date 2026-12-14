"use client";
import { useRouter } from "expo-router";
import { usePlatformI18n } from "@/lib/i18n";
import { useTransactionDetail } from "./queries";
import { useWalletTranslations } from "./use-wallet-translations";

export function useTransactionDetailModel(transactionId: string) {
  const t = useWalletTranslations();
  const { locale } = usePlatformI18n();
  const router = useRouter();
  const query = useTransactionDetail(transactionId);
  return {
    t,
    locale,
    detail: query.data,
    loading: query.isPending,
    loadError: Boolean(query.error),
    refresh: () => {
      void query.refetch();
    },
    goBack: () => {
      router.push("/transactions");
    },
  };
}

export type TransactionDetailModel = ReturnType<typeof useTransactionDetailModel>;
