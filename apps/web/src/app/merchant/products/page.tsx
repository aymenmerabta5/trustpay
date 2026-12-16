import type * as React from "react";
import { Suspense } from "react";
import { requireRequestUser } from "@/lib/require-user";
import { MerchantProductsPage } from "@/features/merchant/page";

async function MerchantProductsContent(): Promise<React.JSX.Element> {
  await requireRequestUser();
  return <MerchantProductsPage />;
}

export default function MerchantProductsRoutePage(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <MerchantProductsContent />
    </Suspense>
  );
}
