import type * as React from "react";
import { Suspense } from "react";
import { PaymentRequestTokenPage } from "@/features/transfers/page";

async function RequestTokenContent({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<React.JSX.Element> {
  const { token } = await params;
  return <PaymentRequestTokenPage token={token} />;
}

export default function RequestTokenRoute({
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
