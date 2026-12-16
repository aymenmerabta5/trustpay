import type * as React from "react";
import { Suspense } from "react";
import { requireRequestUser } from "@/lib/require-user";
import { RecurringPage } from "@/features/lifecycle/page";

async function RecurringContent(): Promise<React.JSX.Element> {
  await requireRequestUser();
  return <RecurringPage />;
}

export default function Page(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <RecurringContent />
    </Suspense>
  );
}
