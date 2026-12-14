import type * as React from "react";
import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createRequestApplicationForRequest } from "@repo/services/application";
import { TransactionsPage } from "@/features/wallet/transactions-page";

async function TransactionsContent(): Promise<React.JSX.Element> {
  const application = await createRequestApplicationForRequest(new Headers(await headers()));
  const me = await application.me();
  if (!me.user) redirect("/auth/sign-in");
  return <TransactionsPage />;
}

export default function Page(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
      <TransactionsContent />
    </Suspense>
  );
}
