import type * as React from "react";
import { Suspense } from "react";
import { CheckoutLinksPage } from "@/features/checkout/page";

export default function PayPage(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <CheckoutLinksPage />
    </Suspense>
  );
}
