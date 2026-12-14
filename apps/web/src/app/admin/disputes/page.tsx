import type * as React from "react";
import { Suspense } from "react";
import { TrustpayShellPlaceholder } from "@/features/trustpay-shell/placeholder-screen";

export default function AdminDisputesPage(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <TrustpayShellPlaceholder route="adminDisputes" />
    </Suspense>
  );
}
