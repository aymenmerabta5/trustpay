import type * as React from "react";
import { Suspense } from "react";
import { requireRequestUser } from "@/lib/require-user";
import { SendPage } from "@/features/transfers/page";

async function SendContent(): Promise<React.JSX.Element> {
  await requireRequestUser();
  return <SendPage />;
}

export default function SendRoute(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <SendContent />
    </Suspense>
  );
}
