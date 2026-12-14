"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { orpcClient } from "@/lib/orpc";
import { authScopedQueryKey, currentQueryAuthScope, type QueryAuthScope } from "@/lib/query-client";

export type DeveloperScope = QueryAuthScope;

async function listApiKeys() {
  return await orpcClient.payments.dev.listApiKeys({ limit: 50 });
}
async function listWebhooks() {
  return await orpcClient.payments.dev.listWebhooks({ limit: 50 });
}
async function listStatements() {
  return await orpcClient.payments.statements.listStatements({ limit: 50 });
}
async function listDeliveries(endpointId: string) {
  return await orpcClient.payments.dev.listWebhookDeliveries({ endpointId, limit: 20 });
}

function useScopedQuery<T>(key: readonly string[], queryFn: () => Promise<T>) {
  const queryClient = useQueryClient();
  const scope = currentQueryAuthScope(queryClient);
  return useQuery<T>({
    queryKey: scope ? authScopedQueryKey(scope, key) : ["auth", "anonymous", "developer", ...key],
    queryFn,
    enabled: scope !== null,
  });
}

export function useDeveloperKeysQuery() {
  return useScopedQuery(["developer", "api-keys"], listApiKeys);
}

export function useDeveloperWebhooksQuery() {
  return useScopedQuery(["developer", "webhooks"], listWebhooks);
}

export function useDeveloperDeliveriesQuery(endpointId: string | null) {
  const queryClient = useQueryClient();
  const scope = currentQueryAuthScope(queryClient);
  return useQuery({
    queryKey: scope
      ? authScopedQueryKey(scope, ["developer", "deliveries", endpointId ?? "none"])
      : ["auth", "anonymous", "developer", "deliveries"],
    queryFn: () => listDeliveries(endpointId ?? ""),
    enabled: scope !== null && endpointId !== null && endpointId.length > 0,
  });
}

export function useStatementsQuery() {
  return useScopedQuery(["developer", "statements"], listStatements);
}

export function useInvalidateDeveloperQueries() {
  const queryClient = useQueryClient();
  return async (): Promise<void> => {
    await invalidateDeveloperQueries(queryClient);
  };
}

export async function invalidateDeveloperQueries(queryClient: ReturnType<typeof useQueryClient>) {
  await queryClient.invalidateQueries({ queryKey: ["developer"] });
  const scope = currentQueryAuthScope(queryClient);
  if (scope) {
    await queryClient.invalidateQueries({ queryKey: authScopedQueryKey(scope, ["developer"]) });
  }
}
