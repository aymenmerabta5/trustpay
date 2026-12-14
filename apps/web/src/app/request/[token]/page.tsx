import type * as React from "react";
import { Suspense } from "react";
import { TrustpayShellPlaceholder } from "@/features/trustpay-shell/placeholder-screen";

async function RequestTokenContent({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<React.JSX.Element> {
  const { token } = await params;
  return <TrustpayShellPlaceholder route="requestToken" detail={token} />;
}

export default function RequestTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <RequestTokenContent params={params} />
    </Suspense>
  );
}
