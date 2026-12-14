"use client";
import * as React from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { orpcClient } from "@/lib/orpc";
import { authScopedQueryKey, currentQueryAuthScope, type QueryAuthScope } from "@/lib/query-client";

export type ProfilesScope = QueryAuthScope;

export type UserProfile = Awaited<ReturnType<typeof orpcClient.payments.profiles.getMyProfile>>;
export type KycStatus = Awaited<ReturnType<typeof orpcClient.payments.profiles.getKycStatus>>;
export type KycDocumentItem = KycStatus["documents"][number];
export type ContactItem = Awaited<
  ReturnType<typeof orpcClient.payments.contacts.listContacts>
>["items"][number];
export type SecurityCenter = Awaited<
  ReturnType<typeof orpcClient.payments.profiles.getSecurityCenter>
>;

const PROFILES_QUERY_ROOT = ["trustpay-profiles"] as const;

export function trustpayProfileQueryKey(scope: QueryAuthScope | null, segment: string) {
  return scope
    ? authScopedQueryKey(scope, [...PROFILES_QUERY_ROOT, segment])
    : ["auth", "anonymous", "trustpay-profiles", segment];
}

function useScopedProfileQuery<T>(segment: string, queryFn: () => Promise<T>) {
  const queryClient = useQueryClient();
  const scope = currentQueryAuthScope(queryClient);
  return useQuery({
    queryKey: trustpayProfileQueryKey(scope, segment),
    queryFn,
    enabled: scope !== null,
  });
}

export function useMyProfileQuery() {
  return useScopedProfileQuery("me", () => orpcClient.payments.profiles.getMyProfile({}));
}

export function useKycStatusQuery() {
  return useScopedProfileQuery("kyc", () => orpcClient.payments.profiles.getKycStatus({}));
}

export function useContactsQuery() {
  return useScopedProfileQuery("contacts", () =>
    orpcClient.payments.contacts.listContacts({ limit: 50 }),
  );
}

export function useRecentContactsQuery() {
  return useScopedProfileQuery("recents", () =>
    orpcClient.payments.contacts.listRecentContacts({ limit: 10 }),
  );
}

export function useSecurityCenterQuery() {
  return useScopedProfileQuery("security", () =>
    orpcClient.payments.profiles.getSecurityCenter({}),
  );
}

/** Invalidate every TrustPay profiles query owned by the current account. */
export async function invalidateTrustpayProfiles(queryClient: QueryClient): Promise<void> {
  await queryClient.invalidateQueries({
    predicate: (query) => query.queryKey.some((part) => part === PROFILES_QUERY_ROOT[0]),
  });
}

/**
 * Workflow-facing invalidation callback. Kept in this adapter so feature
 * workflow hooks never import the query library directly
 * (`frontend-remote-owner`); mirrors the mobile profiles feature.
 */
export function useInvalidateTrustpayProfiles(): () => Promise<void> {
  const queryClient = useQueryClient();
  return React.useCallback(() => invalidateTrustpayProfiles(queryClient), [queryClient]);
}
