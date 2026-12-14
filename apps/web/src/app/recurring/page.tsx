import type * as React from "react";
import { Suspense } from "react";
import { RecurringPage } from "@/features/lifecycle/page";

export default function Page(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <RecurringPage />
    </Suspense>
  );
}
