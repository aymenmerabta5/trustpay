"use client";
import { useCallback } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { orpcClient } from "@/lib/orpc";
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
