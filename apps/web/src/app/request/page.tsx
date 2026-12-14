import type * as React from "react";
import { Suspense } from "react";
import { RequestMoneyPage } from "@/features/transfers/page";

export default function RequestRoute(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <RequestMoneyPage />
    </Suspense>
  );
}
