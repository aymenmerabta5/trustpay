import { useCallback } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { orpcClient } from "@/lib/orpc";
import {
  authScopedQueryKey,
  currentQueryAuthScope,
  queryAuthScopeSignature,
  type QueryAuthScope,
} from "@/lib/query-client";
import type { PaymentRequestItem, TransferItem } from "./models";

export type TransfersScope = QueryAuthScope;

export async function listTransferHistory(): Promise<TransferItem[]> {
  const result = await orpcClient.payments.transfers.listTransfers({ limit: 50 });
  return result.items;
}

export async function listMoneyRequests(): Promise<{
  outgoing: PaymentRequestItem[];
  incoming: PaymentRequestItem[];
}> {
  const [outgoing, incoming] = await Promise.all([
    orpcClient.payments.requests.listPaymentRequests({ limit: 50, role: "requester" }),
    orpcClient.payments.requests.listPaymentRequests({ limit: 50, role: "payer" }),
  ]);
  return { outgoing: outgoing.items, incoming: incoming.items };
}

export async function fetchPaymentRequest(token: string): Promise<PaymentRequestItem> {
  return await orpcClient.payments.requests.getPaymentRequest({ requestId: token });
}

function scopedKey(queryClient: QueryClient, parts: readonly string[]) {
  const scope = currentQueryAuthScope(queryClient);
  return scope ? authScopedQueryKey(scope, [...parts]) : (["auth", "anonymous", ...parts] as const);
}

export function transferHistoryQueryOptions(queryClient: QueryClient) {
  const scope = currentQueryAuthScope(queryClient);
  return {
    queryKey: scopedKey(queryClient, ["transfers", "history"]),
    queryFn: listTransferHistory,
    enabled: scope !== null,
  };
}

export function moneyRequestsQueryOptions(queryClient: QueryClient) {
  const scope = currentQueryAuthScope(queryClient);
  return {
    queryKey: scopedKey(queryClient, ["transfers", "requests"]),
    queryFn: listMoneyRequests,
    enabled: scope !== null,
  };
}

export function paymentRequestQueryOptions(queryClient: QueryClient, token: string) {
  const scope = currentQueryAuthScope(queryClient);
  return {
    queryKey: scopedKey(queryClient, ["transfers", "request", token]),
    queryFn: () => fetchPaymentRequest(token),
    enabled: scope !== null && token.length > 0,
  };
}

export async function invalidateTransferQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: transferHistoryQueryOptions(queryClient).queryKey }),
    queryClient.invalidateQueries({ queryKey: moneyRequestsQueryOptions(queryClient).queryKey }),
  ]);
}

export function useInvalidateTransfers(): () => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(() => invalidateTransferQueries(queryClient), [queryClient]);
}

export function useInvalidatePaymentRequest(token: string): () => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(
    () =>
      queryClient.invalidateQueries({
        queryKey: paymentRequestQueryOptions(queryClient, token).queryKey,
      }),
    [queryClient, token],
  );
}

export function useTransferHistory() {
  return useQuery(transferHistoryQueryOptions(useQueryClient()));
}

export function useMoneyRequests() {
  return useQuery(moneyRequestsQueryOptions(useQueryClient()));
}

export function usePaymentRequest(token: string) {
  return useQuery(paymentRequestQueryOptions(useQueryClient(), token));
}

export function transfersScopeSignature(scope: TransfersScope | null): string {
  return queryAuthScopeSignature(scope);
}
