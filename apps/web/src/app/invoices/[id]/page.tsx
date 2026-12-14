import type * as React from "react";
import { Suspense } from "react";
import { CheckoutInvoicePage } from "@/features/checkout/page";

async function InvoiceContent({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<React.JSX.Element> {
  const { id } = await params;
  return <CheckoutInvoicePage id={id} />;
}

export default function InvoiceRoute({
  params,
}: {
  params: Promise<{ id: string }>;
}): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <InvoiceContent params={params} />
    </Suspense>
  );
}
