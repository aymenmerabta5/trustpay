import type * as React from "react";
import { Suspense } from "react";
import { AdminDisputesPage } from "@/features/disputes/page";

export default function AdminDisputesRoute(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <AdminDisputesPage />
    </Suspense>
  );
}
