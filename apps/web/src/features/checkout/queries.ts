import { useCallback } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { orpcClient } from "@/lib/orpc";
import {
  authScopedQueryKey,
  currentQueryAuthScope,
  queryAuthScopeSignature,
  type QueryAuthScope,
} from "@/lib/query-client";
import type { CheckoutSessionItem, InvoiceItem, PaymentLinkItem } from "./models";

export type CheckoutScope = QueryAuthScope;

export async function listPaymentLinks(): Promise<PaymentLinkItem[]> {
  const result = await orpcClient.payments.links.listPaymentLinks({ limit: 50 });
  return result.items;
}

export async function listCheckoutSessions(): Promise<CheckoutSessionItem[]> {
  const result = await orpcClient.payments.checkout.listCheckoutSessions({
    limit: 50,
    role: "all",
  });
  return result.items;
}

export async function fetchPaymentLink(token: string): Promise<PaymentLinkItem> {
  return await orpcClient.payments.links.getPaymentLink({ linkId: token });
}

export async function fetchInvoice(invoiceId: string): Promise<InvoiceItem> {
  return await orpcClient.payments.merchant.getInvoice({ invoiceId });
}

export interface QrCodeResult {
  dataUrl: string;
  payload: string;
  token: string;
}

/** QR image for a payment link, generated server-side via @repo/pdf. */
export async function fetchQrCode(token: string): Promise<QrCodeResult> {
  const response = await fetch(`/pay/qr?token=${encodeURIComponent(token)}`, {
    credentials: "include",
  });
  if (!response.ok) throw new Error("QR_CODE_UNAVAILABLE");
  const body: unknown = await response.json();
  if (
    typeof body !== "object" ||
    body === null ||
    !("dataUrl" in body) ||
    typeof (body as { dataUrl?: unknown }).dataUrl !== "string"
  ) {
    throw new Error("QR_CODE_UNAVAILABLE");
  }
  return body as QrCodeResult;
}

function scopedKey(queryClient: QueryClient, parts: readonly string[]) {
  const scope = currentQueryAuthScope(queryClient);
  return scope ? authScopedQueryKey(scope, [...parts]) : (["auth", "anonymous", ...parts] as const);
}

export function paymentLinksQueryOptions(queryClient: QueryClient) {
  const scope = currentQueryAuthScope(queryClient);
  return {
    queryKey: scopedKey(queryClient, ["checkout", "links"]),
    queryFn: listPaymentLinks,
    enabled: scope !== null,
  };
}

export function checkoutSessionsQueryOptions(queryClient: QueryClient) {
  const scope = currentQueryAuthScope(queryClient);
  return {
    queryKey: scopedKey(queryClient, ["checkout", "sessions"]),
    queryFn: listCheckoutSessions,
    enabled: scope !== null,
  };
}

export function paymentLinkQueryOptions(queryClient: QueryClient, token: string) {
  return {
    queryKey: scopedKey(queryClient, ["checkout", "link", token]),
    queryFn: () => fetchPaymentLink(token),
    // Link reads by slug token work for guests as well as signed-in payers.
    enabled: token.length > 0,
  };
}

export function invoiceQueryOptions(queryClient: QueryClient, invoiceId: string) {
  const scope = currentQueryAuthScope(queryClient);
  return {
    queryKey: scopedKey(queryClient, ["checkout", "invoice", invoiceId]),
    queryFn: () => fetchInvoice(invoiceId),
    enabled: scope !== null && invoiceId.length > 0,
  };
}

export function qrCodeQueryOptions(queryClient: QueryClient, token: string | null) {
  const scope = currentQueryAuthScope(queryClient);
  return {
    queryKey: scopedKey(queryClient, ["checkout", "qr", token ?? "none"]),
    queryFn: () => fetchQrCode(token ?? ""),
    enabled: scope !== null && token !== null && token.length > 0,
  };
}

export async function invalidateCheckoutQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: paymentLinksQueryOptions(queryClient).queryKey }),
    queryClient.invalidateQueries({
      queryKey: checkoutSessionsQueryOptions(queryClient).queryKey,
    }),
  ]);
}

export function useInvalidateCheckout(): () => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(() => invalidateCheckoutQueries(queryClient), [queryClient]);
}

export function useInvalidatePaymentLink(token: string): () => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(
    () =>
      queryClient.invalidateQueries({
        queryKey: paymentLinkQueryOptions(queryClient, token).queryKey,
      }),
    [queryClient, token],
  );
}

export function usePaymentLinks() {
  return useQuery(paymentLinksQueryOptions(useQueryClient()));
}

export function useCheckoutSessions() {
  return useQuery(checkoutSessionsQueryOptions(useQueryClient()));
}

export function usePaymentLink(token: string) {
  return useQuery(paymentLinkQueryOptions(useQueryClient(), token));
}

export function useInvoice(invoiceId: string) {
  return useQuery(invoiceQueryOptions(useQueryClient(), invoiceId));
}

export function useQrCode(token: string | null) {
  return useQuery(qrCodeQueryOptions(useQueryClient(), token));
}

// ---------------------------------------------------------------------------
// Merchant trust (safety capability)
// ---------------------------------------------------------------------------

export type TrustedMerchantItem = Awaited<
  ReturnType<typeof orpcClient.payments.profiles.safety.listTrustedMerchants>
>[number];

export async function listTrustedMerchants(): Promise<TrustedMerchantItem[]> {
  return await orpcClient.payments.profiles.safety.listTrustedMerchants({});
}

export function trustedMerchantsQueryOptions(queryClient: QueryClient) {
  const scope = currentQueryAuthScope(queryClient);
  return {
    queryKey: scopedKey(queryClient, ["checkout", "trusted-merchants"]),
    queryFn: listTrustedMerchants,
    enabled: scope !== null,
  };
}

export function useTrustedMerchants() {
  return useQuery(trustedMerchantsQueryOptions(useQueryClient()));
}

export function useMerchantTrust(merchantId: string | null | undefined) {
  const query = useTrustedMerchants();
  const trusted = Boolean(
    merchantId && (query.data ?? []).some((merchant) => merchant.merchantId === merchantId),
  );
  return { trusted, isPending: query.isPending };
}

export function checkoutScopeSignature(scope: CheckoutScope | null): string {
  return queryAuthScopeSignature(scope);
}
