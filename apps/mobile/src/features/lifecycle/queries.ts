import { useCallback } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { orpcClient } from "@/lib/orpc";
import { authScopedQueryKey, currentQueryAuthScope, type QueryAuthScope } from "@/lib/query-client";
import type { RecurringItem } from "./models";

export type LifecycleScope = QueryAuthScope;

export async function listMyRecurring(): Promise<RecurringItem[]> {
  const result = await orpcClient.payments.recurring.listRecurring({ limit: 50, role: "payer" });
  return result.items;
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

export async function invalidateLifecycleQueries(queryClient: QueryClient): Promise<void> {
  await queryClient.invalidateQueries({
    queryKey: recurringQueryOptions(queryClient).queryKey,
  });
}

export function useInvalidateLifecycle(): () => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(() => invalidateLifecycleQueries(queryClient), [queryClient]);
}

export function useMyRecurring() {
  return useQuery(recurringQueryOptions(useQueryClient()));
}
