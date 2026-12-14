"use client";
import { useWalletSummary } from "./queries";

export function useWalletSummaryModel() {
  const query = useWalletSummary();
  return {
    summary: query.data,
    loading: query.isPending,
    loadError: Boolean(query.error),
  };
}

export type WalletSummaryModel = ReturnType<typeof useWalletSummaryModel>;
