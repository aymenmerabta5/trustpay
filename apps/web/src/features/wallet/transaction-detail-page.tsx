"use client";
import type * as React from "react";
import { RefundAction } from "@/features/lifecycle/refund-action";
import { TransactionDetailView } from "./components/transaction-detail-view";
import { useTransactionDetailModel } from "./use-transaction-detail";

export function TransactionDetailPage({
  transactionId,
}: {
  transactionId: string;
}): React.JSX.Element {
  const model = useTransactionDetailModel(transactionId);
  return (
    <>
      <TransactionDetailView {...model} />
      {model.detail?.referenceType === "transfer" && model.detail.referenceId ? (
        <div className="mx-auto w-full max-w-6xl px-5 sm:px-8 lg:px-10">
          <RefundAction
            target={{ transferId: model.detail.referenceId, currency: model.detail.currency }}
          />
        </div>
      ) : null}
    </>
  );
}
