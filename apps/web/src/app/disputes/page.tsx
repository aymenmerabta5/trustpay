import type * as React from "react";
import { Suspense } from "react";
import { requireRequestUser } from "@/lib/require-user";
import { DisputesPage } from "@/features/disputes/page";

async function DisputesContent(): Promise<React.JSX.Element> {
  await requireRequestUser();
  return <DisputesPage />;
}

export default function DisputesRoute(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <DisputesContent />
    </Suspense>
  );
}
