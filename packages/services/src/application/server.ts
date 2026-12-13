import "server-only";
import { auth } from "@repo/auth/server";
import { createRequestApplication } from "./facade";
import { rateLimit } from "./rate-limit";
import type { RequestPrincipal } from "./types";
import { createAdminServiceForRequest } from "./composition/admin";
import {
  createIdentityServiceForRequest,
  resolveIdentityActorForRequest,
} from "./composition/identity";
import { createNotificationServiceForRequest } from "./composition/notifications";

async function resolvePrincipal(headers: Headers): Promise<RequestPrincipal | null> {
  const session = await auth.api.getSession({
    headers,
    query: { disableCookieCache: true, disableRefresh: true },
  });
  if (!session?.user) return null;
  const identity = await resolveIdentityActorForRequest({
    sessionId: session.session.id,
    userId: session.user.id,
  });
  if (!identity) return null;
  return {
    userId: identity.user.id,
    identityUserId: identity.user.identityId ?? identity.user.id,
    sessionId: identity.actor.sessionId,
    email: identity.user.email,
    emailVerified: identity.user.emailVerified,
    name: identity.user.name ?? null,
    role: identity.user.role ?? "user",
    banned: identity.user.banned === true,
    authenticatedAt: identity.actor.authenticatedAt,
    activeOrganizationId: identity.actor.activeOrganizationId,
    activeTeamId: identity.actor.activeTeamId,
  };
}

export async function createRequestApplicationForRequest(headers: Headers) {
  const principal = await resolvePrincipal(headers);
  return createRequestApplication({
    principal,
    rateLimit,
    admin: createAdminServiceForRequest(headers),
    identity: createIdentityServiceForRequest(),
    notifications: createNotificationServiceForRequest(),
  });
}
