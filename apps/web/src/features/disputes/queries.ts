import { useCallback } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { orpcClient } from "@/lib/orpc";
import {
  authScopedQueryKey,
  currentQueryAuthScope,
  queryAuthScopeSignature,
  type QueryAuthScope,
} from "@/lib/query-client";
import type { CompletedPaymentItem, DisputeEventItem, DisputeItem } from "./models";

export type DisputesScope = QueryAuthScope;

export async function listDisputes(): Promise<DisputeItem[]> {
  const result = await orpcClient.payments.disputes.listDisputes({ limit: 50, role: "all" });
  return result.items;
}

export async function fetchDispute(disputeId: string): Promise<DisputeItem> {
  return await orpcClient.payments.disputes.getDispute({ disputeId });
}

export async function listDisputeEvents(disputeId: string): Promise<DisputeEventItem[]> {
  const result = await orpcClient.payments.disputes.listDisputeEvents({
    disputeId,
    limit: 100,
  });
  return result.items;
}

/** Completed outgoing transfers eligible for the open-dispute picker. */
export async function listCompletedPayments(): Promise<CompletedPaymentItem[]> {
  const result = await orpcClient.payments.transfers.listTransfers({
    limit: 50,
    direction: "sent",
    status: "completed",
  });
  return result.items;
}

function scopedKey(queryClient: QueryClient, parts: readonly string[]) {
  const scope = currentQueryAuthScope(queryClient);
  return scope ? authScopedQueryKey(scope, [...parts]) : (["auth", "anonymous", ...parts] as const);
}

export function disputesQueryOptions(queryClient: QueryClient) {
  const scope = currentQueryAuthScope(queryClient);
  return {
    queryKey: scopedKey(queryClient, ["disputes", "list"]),
    queryFn: listDisputes,
    enabled: scope !== null,
  };
}

export function disputeQueryOptions(queryClient: QueryClient, disputeId: string) {
  const scope = currentQueryAuthScope(queryClient);
  return {
    queryKey: scopedKey(queryClient, ["disputes", "detail", disputeId]),
    queryFn: () => fetchDispute(disputeId),
    enabled: scope !== null && disputeId.length > 0,
  };
}

export function disputeEventsQueryOptions(queryClient: QueryClient, disputeId: string) {
  const scope = currentQueryAuthScope(queryClient);
  return {
    queryKey: scopedKey(queryClient, ["disputes", "events", disputeId]),
    queryFn: () => listDisputeEvents(disputeId),
    enabled: scope !== null && disputeId.length > 0,
  };
}

export function completedPaymentsQueryOptions(queryClient: QueryClient) {
  const scope = currentQueryAuthScope(queryClient);
  return {
    queryKey: scopedKey(queryClient, ["disputes", "completed-payments"]),
    queryFn: listCompletedPayments,
    enabled: scope !== null,
  };
}

export async function invalidateDisputeQueries(
  queryClient: QueryClient,
  disputeId?: string,
): Promise<void> {
  const invalidations: Promise<void>[] = [
    queryClient.invalidateQueries({ queryKey: disputesQueryOptions(queryClient).queryKey }),
  ];
  if (disputeId) {
    invalidations.push(
      queryClient.invalidateQueries({
        queryKey: disputeQueryOptions(queryClient, disputeId).queryKey,
      }),
      queryClient.invalidateQueries({
        queryKey: disputeEventsQueryOptions(queryClient, disputeId).queryKey,
      }),
    );
  }
  await Promise.all(invalidations);
}

export function useInvalidateDisputes(disputeId?: string): () => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(
    () => invalidateDisputeQueries(queryClient, disputeId),
    [queryClient, disputeId],
  );
}

export function useDisputes() {
  return useQuery(disputesQueryOptions(useQueryClient()));
}

export function useDispute(disputeId: string) {
  return useQuery(disputeQueryOptions(useQueryClient(), disputeId));
}

export function useDisputeEvents(disputeId: string) {
  return useQuery(disputeEventsQueryOptions(useQueryClient(), disputeId));
}

export function useCompletedPayments() {
  return useQuery(completedPaymentsQueryOptions(useQueryClient()));
}

export function disputesScopeSignature(scope: DisputesScope | null): string {
  return queryAuthScopeSignature(scope);
}
