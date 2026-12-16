import type { ComponentProps as GhostinitPageProps } from "react";
import { Suspense } from "react";
import { RequestLocalizedMetadataBoundary } from "@/lib/request-localized-metadata";
import { requireRequestUser } from "@/lib/require-user";
import { AgentPage as GhostinitPageContent } from "@/features/agent/page";

async function AuthorizedAgentPage(
  props: GhostinitPageProps<typeof GhostinitPageContent> & object,
) {
  await requireRequestUser();
  return <GhostinitPageContent {...props} />;
}

export default function RequestLocalizedPage(
  props: GhostinitPageProps<typeof GhostinitPageContent> & object,
) {
  return (
    <>
      <RequestLocalizedMetadataBoundary />
      <Suspense fallback={<div className="min-h-64" aria-busy="true" />}>
        <AuthorizedAgentPage {...props} />
      </Suspense>
    </>
  );
}
