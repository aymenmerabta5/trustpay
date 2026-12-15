import type * as React from "react";
import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getRequestUser } from "@repo/auth";
import { RequestLocalizedMetadataBoundary } from "@/lib/request-localized-metadata";
import { SignUpScreen } from "@/features/auth/sign-up-screen";
import { AuthRouteSkeleton } from "@/features/system/auth-route-skeleton";

async function SignUpContent(): Promise<React.JSX.Element> {
  const user = await getRequestUser(await headers());
  if (user) redirect("/dashboard");
  return <SignUpScreen />;
}

export default function Page(): React.JSX.Element {
  return (
    <>
      <RequestLocalizedMetadataBoundary />
      <Suspense fallback={<AuthRouteSkeleton />}>
        <SignUpContent />
      </Suspense>
    </>
  );
}
