import type * as React from "react";
import { Suspense } from "react";
import { TrustpayShellPlaceholder } from "@/features/trustpay-shell/placeholder-screen";

async function PayTokenContent({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<React.JSX.Element> {
  const { token } = await params;
  return <TrustpayShellPlaceholder route="payToken" detail={token} />;
}

export default function PayTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <PayTokenContent params={params} />
    </Suspense>
  );
}
