import type * as React from "react";
import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createRequestApplicationForRequest } from "@repo/services/application";
import { TransactionDetailPage } from "@/features/wallet/transaction-detail-page";

async function TransactionDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<React.JSX.Element> {
  const application = await createRequestApplicationForRequest(new Headers(await headers()));
  const me = await application.me();
  if (!me.user) redirect("/auth/sign-in");
  const { id } = await params;
  return <TransactionDetailPage transactionId={id} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <TransactionDetailContent params={params} />
    </Suspense>
  );
}
