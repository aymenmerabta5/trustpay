"use client";
import { useCallback } from "react";
import { useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import { identityClient } from "@/lib/auth-client";
import { orpcClient } from "@/lib/orpc";
import { authScopedQueryKey, currentQueryAuthScope } from "@/lib/query-client";

export type ApiKeyItem = Awaited<
  ReturnType<typeof orpcClient.payments.dev.listApiKeys>
>["items"][number];
export type WebhookItem = Awaited<
  ReturnType<typeof orpcClient.payments.dev.listWebhooks>
>["items"][number];
export type WebhookDeliveryItem = Awaited<
  ReturnType<typeof orpcClient.payments.dev.listWebhookDeliveries>
>["items"][number];
export type StatementSummaryItem = Awaited<
  ReturnType<typeof orpcClient.payments.statements.listStatements>
>["items"][number];
export type StatementDetail = Awaited<
  ReturnType<typeof orpcClient.payments.statements.getStatement>
>;

const DEVELOPER_QUERY_ROOT = "trustpay-developer";

function useScopedQuery<T>(segment: readonly string[], queryFn: () => Promise<T>, enabled = true) {
  const queryClient = useQueryClient();
  const scope = currentQueryAuthScope(queryClient);
  return useQuery({
    queryKey: scope
      ? authScopedQueryKey(scope, [DEVELOPER_QUERY_ROOT, ...segment])
      : ["auth", "anonymous", DEVELOPER_QUERY_ROOT, ...segment],
    queryFn,
    enabled: scope !== null && enabled,
  });
}

export function useDeveloperSession() {
  return identityClient.useSession();
}

export function useDeveloperKeysQuery() {
  return useScopedQuery(["api-keys"], () => orpcClient.payments.dev.listApiKeys({ limit: 50 }));
}

export function useDeveloperWebhooksQuery() {
  return useScopedQuery(["webhooks"], () => orpcClient.payments.dev.listWebhooks({ limit: 50 }));
}

export function useDeveloperDeliveriesQuery(endpointId: string | null) {
  return useScopedQuery(
    ["deliveries", endpointId ?? "none"],
    () =>
      orpcClient.payments.dev.listWebhookDeliveries({
        endpointId: endpointId ?? "",
        limit: 20,
      }),
    endpointId !== null && endpointId.length > 0,
  );
}

export function useStatementsQuery() {
  return useScopedQuery(["statements"], () =>
    orpcClient.payments.statements.listStatements({ limit: 50 }),
  );
}

export function useStatementDetailQuery(statementId: string | null) {
  const queryClient = useQueryClient();
  const scope = currentQueryAuthScope(queryClient);
  return useQuery({
    queryKey: scope
      ? authScopedQueryKey(scope, [DEVELOPER_QUERY_ROOT, "statement", statementId ?? "none"])
      : ["auth", "anonymous", DEVELOPER_QUERY_ROOT, "statement", statementId ?? "none"],
    queryFn: () => orpcClient.payments.statements.getStatement({ statementId: statementId ?? "" }),
    enabled: scope !== null && statementId !== null && statementId.length > 0,
  });
}

export function useRefreshDeveloperQueries() {
  const queryClient = useQueryClient();
  const refreshing =
    useIsFetching({
      predicate: (query) =>
        query.state.data !== undefined &&
        query.queryKey.some((part) => part === DEVELOPER_QUERY_ROOT),
    }) > 0;
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({
      predicate: (query) => query.queryKey.some((part) => part === DEVELOPER_QUERY_ROOT),
    });
  }, [queryClient]);
  return { refreshing, refresh };
}
