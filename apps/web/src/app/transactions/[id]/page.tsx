import type * as React from "react";
import { Suspense } from "react";
import { TrustpayShellPlaceholder } from "@/features/trustpay-shell/placeholder-screen";

async function TransactionDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<React.JSX.Element> {
  const { id } = await params;
  return <TrustpayShellPlaceholder route="transactionDetail" detail={id} />;
}

export default function TransactionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <TransactionDetailContent params={params} />
    </Suspense>
  );
}
