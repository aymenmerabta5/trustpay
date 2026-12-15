import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { identityClient } from "@/lib/auth-client";
import { orpcClient } from "@/lib/orpc";
import { authScopedQueryKey, currentQueryAuthScope, type QueryAuthScope } from "@/lib/query-client";

export type MerchantScope = QueryAuthScope;

export interface Merchant {
  id: string;
  ownerUserId: string;
  businessName: string;
  slug: string;
  email: string;
  currency: string;
  status: string;
  feeBps: number;
  feeFixedMinor: number;
  logoStorageKey: string | null;
  createdAt: string;
}

export interface Product {
  id: string;
  merchantId: string;
  name: string;
  description: string | null;
  sku: string | null;
  currency: string;
  priceMinor: number;
  status: string;
  paymentLinkId: string | null;
  paymentLinkSlug: string | null;
  imageStorageKey: string | null;
  createdAt: string;
}

export interface Invoice {
  id: string;
  merchantId: string;
  payerUserId: string | null;
  payerEmail: string | null;
  number: string;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  netMinor: number;
  taxMinor: number;
  status: string;
  dueAt: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface Payout {
  id: string;
  merchantId: string;
  currency: string;
  amountMinor: number;
  feeMinor: number;
  netMinor: number;
  status: string;
  createdAt: string;
  completedAt: string | null;
}

function scopedKey(queryClient: QueryClient, parts: readonly string[]) {
  const scope = currentQueryAuthScope(queryClient);
  return scope
    ? authScopedQueryKey(scope, ["merchant", ...parts])
    : (["auth", "anonymous", "merchant", ...parts] as const);
}

function enabledFor(queryClient: QueryClient): boolean {
  return currentQueryAuthScope(queryClient) !== null;
}

/** Current signed-in user id from the query auth scope (for payer checks). */
export function useCurrentUserId(): string | null {
  const queryClient = useQueryClient();
  return currentQueryAuthScope(queryClient)?.userId ?? null;
}

/** Auth session for the merchant routes' signed-in/signed-out guard. */
export function useMerchantSession() {
  return identityClient.useSession();
}

export function useMyMerchant() {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: scopedKey(queryClient, ["me"]),
    queryFn: async () => (await orpcClient.payments.merchant.getMyMerchant({})).merchant,
    enabled: enabledFor(queryClient),
  });
}

export function useProducts(enabled: boolean) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: scopedKey(queryClient, ["products"]),
    queryFn: async () => (await orpcClient.payments.merchant.listProducts({ limit: 50 })).items,
    enabled: enabledFor(queryClient) && enabled,
  });
}

export function useInvoices() {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: scopedKey(queryClient, ["invoices"]),
    queryFn: async () => (await orpcClient.payments.merchant.listInvoices({ limit: 50 })).items,
    enabled: enabledFor(queryClient),
  });
}

export function usePayouts(enabled: boolean) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: scopedKey(queryClient, ["payouts"]),
    queryFn: async () => (await orpcClient.payments.merchant.listPayouts({ limit: 50 })).items,
    enabled: enabledFor(queryClient) && enabled,
  });
}

export async function invalidateMerchantQueries(queryClient: QueryClient): Promise<void> {
  const partsList: readonly (readonly string[])[] = [
    ["me"],
    ["products"],
    ["invoices"],
    ["payouts"],
  ];
  await Promise.all(
    partsList.map((parts) =>
      queryClient.invalidateQueries({ queryKey: scopedKey(queryClient, parts) }),
    ),
  );
}

export function useInvalidateMerchantQueries(): () => Promise<void> {
  const queryClient = useQueryClient();
  return async () => {
    await invalidateMerchantQueries(queryClient);
  };
}

/** Machine error code from an RPC failure (for i18n mapping in hooks). */
export function merchantErrorCode(error: unknown): string {
  if (!error || typeof error !== "object") return "";
  const record = error as { code?: unknown; data?: { code?: unknown } };
  if (typeof record.data?.code === "string") return record.data.code;
  return typeof record.code === "string" ? record.code : "";
}
