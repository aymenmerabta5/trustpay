"use client";
import type * as React from "react";
import { TransactionDetailView } from "./components/transaction-detail-view";
import { useTransactionDetailModel } from "./use-transaction-detail";

export function TransactionDetailPage({
  transactionId,
}: {
  transactionId: string;
}): React.JSX.Element {
  return <TransactionDetailView {...useTransactionDetailModel(transactionId)} />;
}
