"use client";
import { useTransactionDetail } from "./queries";

export function useTransactionDetailModel(transactionId: string) {
  const query = useTransactionDetail(transactionId);
  return {
    detail: query.data,
    loading: query.isPending,
    loadError: Boolean(query.error),
    refresh: () => {
      void query.refetch();
    },
  };
}

export type TransactionDetailModel = ReturnType<typeof useTransactionDetailModel>;
