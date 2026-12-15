"use client";
import type * as React from "react";
import { RefundAction } from "@/features/lifecycle/refund-action";
import { useLifecycleT } from "@/features/lifecycle/use-lifecycle-translations";
import { TransactionDetailView } from "./components/transaction-detail-view";
import { useTransactionDetailModel } from "./use-transaction-detail";

export function TransactionDetailPage({
  transactionId,
}: {
  transactionId: string;
}): React.JSX.Element {
  const model = useTransactionDetailModel(transactionId);
  const t = useLifecycleT();
  const detail = model.detail;
  const footer =
    detail?.referenceType === "transfer" && detail.referenceId ? (
      <RefundAction target={{ transferId: detail.referenceId, currency: detail.currency }} t={t} />
    ) : undefined;
  return <TransactionDetailView {...model} footer={footer} />;
}
