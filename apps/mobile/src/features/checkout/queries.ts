import { useCallback } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { orpcClient } from "@/lib/orpc";
import { authScopedQueryKey, currentQueryAuthScope, type QueryAuthScope } from "@/lib/query-client";
import type { PaymentLinkItem } from "./models";

export type CheckoutScope = QueryAuthScope;

export async function fetchPaymentLink(token: string): Promise<PaymentLinkItem> {
  return await orpcClient.payments.links.getPaymentLink({ linkId: token });
}

function scopedKey(queryClient: QueryClient, parts: readonly string[]) {
  const scope = currentQueryAuthScope(queryClient);
  return scope ? authScopedQueryKey(scope, [...parts]) : (["auth", "anonymous", ...parts] as const);
}

export function paymentLinkQueryOptions(queryClient: QueryClient, token: string) {
  const scope = currentQueryAuthScope(queryClient);
  return {
    queryKey: scopedKey(queryClient, ["checkout", "link", token]),
    queryFn: () => fetchPaymentLink(token),
    enabled: scope !== null && token.length > 0,
  };
}

export async function invalidatePaymentLinkQuery(
  queryClient: QueryClient,
  token: string,
): Promise<void> {
  await queryClient.invalidateQueries({
    queryKey: paymentLinkQueryOptions(queryClient, token).queryKey,
  });
}

export function useInvalidatePaymentLink(token: string): () => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(() => invalidatePaymentLinkQuery(queryClient, token), [queryClient, token]);
}

export function usePaymentLink(token: string) {
  return useQuery(paymentLinkQueryOptions(useQueryClient(), token));
}
