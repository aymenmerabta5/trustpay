import { useCallback } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Platform } from "react-native";
import { env } from "@repo/config/expo";
import { authClient } from "@/lib/auth-client";
import { orpcClient } from "@/lib/orpc";
import { authScopedQueryKey, currentQueryAuthScope, type QueryAuthScope } from "@/lib/query-client";
import {
  normalizeApiBaseUrl,
  type CheckoutSessionItem,
  type InvoiceItem,
  type PaymentLinkItem,
} from "./models";

export type CheckoutScope = QueryAuthScope;

export async function fetchPaymentLink(token: string): Promise<PaymentLinkItem> {
  return await orpcClient.payments.links.getPaymentLink({ linkId: token });
}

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

export async function fetchInvoice(invoiceId: string): Promise<InvoiceItem> {
  return await orpcClient.payments.merchant.getInvoice({ invoiceId });
}

/** Payment-scoped invoice PDF bytes from the Next server route. */
export async function fetchInvoicePdf(invoice: InvoiceItem): Promise<Uint8Array> {
  const response = await fetchCheckoutApi(`/api/invoices/${encodeURIComponent(invoice.id)}/pdf`);
  if (!response.ok) throw new Error(`INVOICE_PDF_${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

/** Base URL of the Next server that hosts the QR image and invoice PDF routes. */
export function checkoutApiBaseUrl(): string | null {
  return normalizeApiBaseUrl(env.EXPO_PUBLIC_API_URL ?? env.EXPO_PUBLIC_APP_URL);
}

async function checkoutApiHeaders(): Promise<Record<string, string>> {
  if (Platform.OS === "web") return {};
  const cookie = await authClient.getCookie().catch(() => null);
  return cookie ? { cookie } : {};
}

/**
 * Calls the server-rendered checkout endpoints (QR image, invoice PDF) with
 * the same Better Auth cookie the oRPC link forwards on native. These are
 * plain HTTP routes, not oRPC procedures, so they cannot go through orpcClient.
 */
export async function fetchCheckoutApi(path: string, init?: RequestInit): Promise<Response> {
  const base = checkoutApiBaseUrl();
  if (!base) throw new Error("CHECKOUT_API_URL_UNAVAILABLE");
  return await fetch(`${base}${path}`, {
    ...init,
    credentials: Platform.OS === "web" ? "include" : "omit",
    headers: { ...(await checkoutApiHeaders()), ...init?.headers },
  });
}

export interface QrCodeResult {
  dataUrl: string;
  payload: string;
  token: string;
}

/** QR image for a payment link, generated server-side by the web /pay/qr route. */
export async function fetchQrCode(token: string): Promise<QrCodeResult> {
  const response = await fetchCheckoutApi(`/pay/qr?token=${encodeURIComponent(token)}`);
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

export function paymentLinkQueryOptions(queryClient: QueryClient, token: string) {
  return {
    queryKey: scopedKey(queryClient, ["checkout", "link", token]),
    queryFn: () => fetchPaymentLink(token),
    // Link reads by token work for guests as well as signed-in payers.
    enabled: token.length > 0,
  };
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

export function usePaymentLinks() {
  return useQuery(paymentLinksQueryOptions(useQueryClient()));
}

export function useCheckoutSessions() {
  return useQuery(checkoutSessionsQueryOptions(useQueryClient()));
}

export function useInvoice(invoiceId: string) {
  return useQuery(invoiceQueryOptions(useQueryClient(), invoiceId));
}

export function useQrCode(token: string | null) {
  return useQuery(qrCodeQueryOptions(useQueryClient(), token));
}

export function useInvalidateCheckout(): () => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: paymentLinksQueryOptions(queryClient).queryKey }),
      queryClient.invalidateQueries({
        queryKey: checkoutSessionsQueryOptions(queryClient).queryKey,
      }),
    ]);
  }, [queryClient]);
}
