import type * as React from "react";
import { Suspense } from "react";
import { TrustpayShellPlaceholder } from "@/features/trustpay-shell/placeholder-screen";

export default function RecurringPage(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <TrustpayShellPlaceholder route="recurring" />
    </Suspense>
  );
}
