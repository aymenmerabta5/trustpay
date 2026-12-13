import type * as React from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { createRequestApplicationForRequest } from "@repo/services/application";
import { NotificationsPage } from "@/features/notifications/page";

async function NotificationsData(): Promise<React.JSX.Element> {
  const application = await createRequestApplicationForRequest(new Headers(await headers()));
  const me = await application.me();
  if (!me.user) redirect("/auth/sign-in");
  const result = await application.notifications.listInbox({ limit: 50, unreadOnly: false });
  const initialScope = me.sessionId
    ? {
        userId: me.user.id,
        sessionId: me.sessionId,
        tenantId: me.activeOrganizationId,
        teamId: me.activeTeamId,
      }
    : undefined;
  return <NotificationsPage initialItems={result.items} initialScope={initialScope} />;
}

export default function Page(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="min-h-48" aria-busy="true" />}>
      <NotificationsData />
    </Suspense>
  );
}
