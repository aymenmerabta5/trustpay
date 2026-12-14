import type * as React from "react";
import { Suspense } from "react";
import { TrustpayShellPlaceholder } from "@/features/trustpay-shell/placeholder-screen";

async function DisputeDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<React.JSX.Element> {
  const { id } = await params;
  return <TrustpayShellPlaceholder route="disputeDetail" detail={id} />;
}

export default function DisputeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <DisputeDetailContent params={params} />
    </Suspense>
  );
}
