import type * as React from "react";
import { Suspense } from "react";
import { requireRequestUser } from "@/lib/require-user";
import { MerchantPage } from "@/features/merchant/page";

async function MerchantContent(): Promise<React.JSX.Element> {
  await requireRequestUser();
  return <MerchantPage />;
}

export default function MerchantRoutePage(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <MerchantContent />
    </Suspense>
  );
}
