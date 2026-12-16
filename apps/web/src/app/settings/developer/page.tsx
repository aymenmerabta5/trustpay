import type * as React from "react";
import { Suspense } from "react";
import { requireRequestUser } from "@/lib/require-user";
import { DeveloperPage } from "@/features/developer/developer-page";

async function DeveloperSettingsContent(): Promise<React.JSX.Element> {
  await requireRequestUser();
  return <DeveloperPage />;
}

export default function DeveloperSettingsPage(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <DeveloperSettingsContent />
    </Suspense>
  );
}
