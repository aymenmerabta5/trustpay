import type * as React from "react";
import { Suspense } from "react";
import { requireRequestUser } from "@/lib/require-user";
import { StatementsPage } from "@/features/developer/statements-page";

async function StatementsSettingsContent(): Promise<React.JSX.Element> {
  await requireRequestUser();
  return <StatementsPage />;
}

export default function StatementsSettingsPage(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <StatementsSettingsContent />
    </Suspense>
  );
}
