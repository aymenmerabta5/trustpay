import type * as React from "react";
import { Suspense } from "react";
import { DisputesPage } from "@/features/disputes/page";

export default function DisputesRoute(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <DisputesPage />
    </Suspense>
  );
}
