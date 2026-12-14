import type * as React from "react";
import { Suspense } from "react";
import { SendPage } from "@/features/transfers/page";

export default function SendRoute(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <SendPage />
    </Suspense>
  );
}
