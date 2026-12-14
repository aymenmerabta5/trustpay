import type * as React from "react";
import { Suspense } from "react";
import { MerchantPage } from "@/features/merchant/page";

export default function MerchantRoutePage(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <MerchantPage />
    </Suspense>
  );
}
