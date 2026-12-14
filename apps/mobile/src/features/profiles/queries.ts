"use client";
import { useCallback } from "react";
import { useIsFetching, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { identityClient } from "@/lib/auth-client";
import { orpc, orpcClient } from "@/lib/orpc";
import { authScopedQueryKey, currentQueryAuthScope } from "@/lib/query-client";

export type UserProfile = Awaited<ReturnType<typeof orpcClient.payments.profiles.getMyProfile>>;
export type KycStatus = Awaited<ReturnType<typeof orpcClient.payments.profiles.getKycStatus>>;
export type ContactItem = Awaited<
  ReturnType<typeof orpcClient.payments.contacts.listContacts>
>["items"][number];
export type SecurityCenter = Awaited<
  ReturnType<typeof orpcClient.payments.profiles.getSecurityCenter>
>;

const PROFILES_QUERY_ROOT = "trustpay-profiles";

export function useMyProfileQuery() {
  const queryClient = useQueryClient();
  const scope = currentQueryAuthScope(queryClient);
  return useQuery({
    queryKey: scope
      ? authScopedQueryKey(scope, [PROFILES_QUERY_ROOT, "me"])
      : ["auth", "anonymous", PROFILES_QUERY_ROOT, "me"],
    queryFn: () => orpcClient.payments.profiles.getMyProfile({}),
    enabled: scope !== null,
  });
}

export function useKycStatusQuery() {
  const queryClient = useQueryClient();
  const scope = currentQueryAuthScope(queryClient);
  return useQuery({
    queryKey: scope
      ? authScopedQueryKey(scope, [PROFILES_QUERY_ROOT, "kyc"])
      : ["auth", "anonymous", PROFILES_QUERY_ROOT, "kyc"],
    queryFn: () => orpcClient.payments.profiles.getKycStatus({}),
    enabled: scope !== null,
  });
}

export function useContactsQuery() {
  const queryClient = useQueryClient();
  const scope = currentQueryAuthScope(queryClient);
  return useQuery({
    queryKey: scope
      ? authScopedQueryKey(scope, [PROFILES_QUERY_ROOT, "contacts"])
      : ["auth", "anonymous", PROFILES_QUERY_ROOT, "contacts"],
    queryFn: () => orpcClient.payments.contacts.listContacts({ limit: 50 }),
    enabled: scope !== null,
  });
}

export function useRecentContactsQuery() {
  const queryClient = useQueryClient();
  const scope = currentQueryAuthScope(queryClient);
  return useQuery({
    queryKey: scope
      ? authScopedQueryKey(scope, [PROFILES_QUERY_ROOT, "recents"])
      : ["auth", "anonymous", PROFILES_QUERY_ROOT, "recents"],
    queryFn: () => orpcClient.payments.contacts.listRecentContacts({ limit: 10 }),
    enabled: scope !== null,
  });
}

export function useSecurityCenterQuery() {
  const queryClient = useQueryClient();
  const scope = currentQueryAuthScope(queryClient);
  return useQuery({
    queryKey: scope
      ? authScopedQueryKey(scope, [PROFILES_QUERY_ROOT, "security"])
      : ["auth", "anonymous", PROFILES_QUERY_ROOT, "security"],
    queryFn: () => orpcClient.payments.profiles.getSecurityCenter({}),
    enabled: scope !== null,
  });
}

export async function invalidateTrustpayProfiles(queryClient: QueryClient): Promise<void> {
  await queryClient.invalidateQueries({
    predicate: (query) => query.queryKey.some((part) => part === PROFILES_QUERY_ROOT),
  });
}

export function useInvalidateTrustpayProfiles(): () => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(() => invalidateTrustpayProfiles(queryClient), [queryClient]);
}

/** Whether a Better Auth session exists, independent of the API scope. */
export function useProfileSessionState() {
  const session = identityClient.useSession();
  return { signedIn: Boolean(session.data?.user), isPending: session.isPending };
}

/**
 * Account identity for the profile summary. Mirrors the settings identity
 * query: the canonical `me` request carries the role, the session supplies
 * pending state while the application request is in flight.
 */
export function useProfileAccountQuery() {
  const session = identityClient.useSession();
  const queryClient = useQueryClient();
  const scope = currentQueryAuthScope(queryClient);
  const options = orpc.me.queryOptions();
  const application = useQuery({
    ...options,
    queryKey: scope
      ? authScopedQueryKey(scope, [PROFILES_QUERY_ROOT, "account"])
      : ["auth", "anonymous", PROFILES_QUERY_ROOT, "account"],
    enabled: Boolean(scope),
  });
  return {
    user: application.data?.user ?? null,
    isPending: session.isPending || (Boolean(session.data?.user) && application.isPending),
    error: session.error ?? application.error,
    retry: () => {
      void session.refetch();
      void application.refetch();
    },
  };
}

/** Pull-to-refresh state for every TrustPay profiles query of this account. */
export function useRefreshTrustpayProfiles() {
  const queryClient = useQueryClient();
  const refreshing =
    useIsFetching({
      predicate: (query) =>
        query.state.data !== undefined &&
        query.queryKey.some((part) => part === PROFILES_QUERY_ROOT),
    }) > 0;
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({
      predicate: (query) => query.queryKey.some((part) => part === PROFILES_QUERY_ROOT),
    });
  }, [queryClient]);
  return { refreshing, refresh };
}
