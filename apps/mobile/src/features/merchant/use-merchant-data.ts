"use client";
import {
  useCurrentUserId,
  useInvoices,
  useInvalidateMerchantQueries,
  useMyMerchant,
  usePayouts,
  useProducts,
} from "./queries";

/** Remote merchant data shared by the merchant workspace sections. */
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
    refresh: async (): Promise<void> => {
      await invalidate();
    },
  };
}

export type MerchantDataModel = ReturnType<typeof useMerchantData>;
