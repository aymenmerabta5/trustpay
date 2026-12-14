import type * as React from "react";
import { Suspense } from "react";
import { AttackLabPage } from "@/features/attack-lab/page";

export default function AdminLabPage(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <AttackLabPage />
    </Suspense>
  );
}
