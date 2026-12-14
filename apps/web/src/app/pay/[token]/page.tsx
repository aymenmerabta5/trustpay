import type * as React from "react";
import { Suspense } from "react";
import { PayTokenPage } from "@/features/checkout/page";

async function PayTokenContent({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<React.JSX.Element> {
  const { token } = await params;
  return <PayTokenPage token={token} />;
}

export default function PayTokenRoute({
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
