import type * as React from "react";
import { Suspense } from "react";
import { requireRequestUser } from "@/lib/require-user";
import { DisputeDetailPage } from "@/features/disputes/page";

async function DisputeDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<React.JSX.Element> {
  await requireRequestUser();
  const { id } = await params;
  return <DisputeDetailPage disputeId={id} />;
}

export default function DisputeDetailRoute({
  params,
}: {
  params: Promise<{ id: string }>;
}): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <DisputeDetailContent params={params} />
    </Suspense>
  );
}
