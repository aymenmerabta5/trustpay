import type * as React from "react";
import { Suspense } from "react";
import { MerchantProductsPage } from "@/features/merchant/page";

export default function MerchantProductsRoutePage(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <MerchantProductsPage />
    </Suspense>
  );
}
