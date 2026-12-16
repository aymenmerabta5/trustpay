import type * as React from "react";
import { Suspense } from "react";
import { requireRequestUser } from "@/lib/require-user";
import { CheckoutLinksPage } from "@/features/checkout/page";

async function PayContent(): Promise<React.JSX.Element> {
  await requireRequestUser();
  return <CheckoutLinksPage />;
}

export default function PayPage(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <PayContent />
    </Suspense>
  );
}
