import { useCallback } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { orpcClient } from "@/lib/orpc";
import {
  authScopedQueryKey,
  currentQueryAuthScope,
  queryAuthScopeSignature,
  type QueryAuthScope,
} from "@/lib/query-client";
import type { RecurringItem, RefundItem } from "./models";

export type LifecycleScope = QueryAuthScope;

export async function listMyRecurring(): Promise<RecurringItem[]> {
  const result = await orpcClient.payments.recurring.listRecurring({ limit: 50, role: "payer" });
  return result.items;
}

export async function listMyRefunds(): Promise<RefundItem[]> {
  const [requested, incoming] = await Promise.all([
    orpcClient.payments.refunds.listRefunds({ limit: 50, role: "requester" }),
    orpcClient.payments.refunds.listRefunds({ limit: 50, role: "merchant" }),
  ]);
  const byId = new Map<string, RefundItem>();
  for (const item of [...requested.items, ...incoming.items]) byId.set(item.id, item);
  return [...byId.values()];
}

function scopedKey(queryClient: QueryClient, parts: readonly string[]) {
  const scope = currentQueryAuthScope(queryClient);
  return scope ? authScopedQueryKey(scope, [...parts]) : (["auth", "anonymous", ...parts] as const);
}

export function recurringQueryOptions(queryClient: QueryClient) {
  const scope = currentQueryAuthScope(queryClient);
  return {
    queryKey: scopedKey(queryClient, ["lifecycle", "recurring"]),
    queryFn: listMyRecurring,
    enabled: scope !== null,
  };
}

export function refundsQueryOptions(queryClient: QueryClient) {
  const scope = currentQueryAuthScope(queryClient);
  return {
    queryKey: scopedKey(queryClient, ["lifecycle", "refunds"]),
    queryFn: listMyRefunds,
    enabled: scope !== null,
  };
}

export async function invalidateLifecycleQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: recurringQueryOptions(queryClient).queryKey }),
    queryClient.invalidateQueries({ queryKey: refundsQueryOptions(queryClient).queryKey }),
  ]);
}

export function useInvalidateLifecycle(): () => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(() => invalidateLifecycleQueries(queryClient), [queryClient]);
}

export function useMyRecurring() {
  return useQuery(recurringQueryOptions(useQueryClient()));
}

export function useMyRefunds() {
  return useQuery(refundsQueryOptions(useQueryClient()));
}

export function lifecycleScopeSignature(scope: LifecycleScope | null): string {
  return queryAuthScopeSignature(scope);
}
