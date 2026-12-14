"use client";
import {
  useCurrentUserId,
  useInvoices,
  useMyMerchant,
  usePayouts,
  useProducts,
  useInvalidateMerchantQueries,
} from "./queries";

/** Remote merchant data (feature-root queries.ts owns the clients). */
export function useMerchantData() {
  const currentUserId = useCurrentUserId();
  const invalidate = useInvalidateMerchantQueries();
  const merchantQuery = useMyMerchant();
  const merchant = merchantQuery.data ?? null;
  const hasMerchant = merchant !== null;
  const productsQuery = useProducts(hasMerchant);
  const invoicesQuery = useInvoices();
  const payoutsQuery = usePayouts(hasMerchant);

  return {
    merchant,
    currentUserId,
    products: productsQuery.data ?? [],
    invoices: invoicesQuery.data ?? [],
    payouts: payoutsQuery.data ?? [],
    loading: merchantQuery.isPending,
    refreshing: merchantQuery.isFetching,
    loadError: Boolean(
      merchantQuery.error || productsQuery.error || invoicesQuery.error || payoutsQuery.error,
    ),
    refresh: () => {
      void invalidate();
    },
  };
}

export type MerchantDataModel = ReturnType<typeof useMerchantData>;
