import type * as React from "react";
import { Suspense } from "react";
import { requireRequestUser } from "@/lib/require-user";
import { RequestMoneyPage } from "@/features/transfers/page";

async function RequestContent(): Promise<React.JSX.Element> {
  await requireRequestUser();
  return <RequestMoneyPage />;
}

export default function RequestRoute(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <RequestContent />
    </Suspense>
  );
}
