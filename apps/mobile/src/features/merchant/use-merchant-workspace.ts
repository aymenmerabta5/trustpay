"use client";
import { usePlatformI18n } from "@/lib/i18n";
import {
  merchantErrorCode,
  useInvoices,
  useInvalidateMerchantQueries,
  useMyMerchant,
  usePayouts,
  useProducts,
} from "./queries";
import { useMerchantT } from "./use-merchant-translations";

/**
 * Read-only merchant workspace (sales + payouts). Writes (onboarding,
 * products, invoices, payouts) live on web; mobile mirrors the settled
 * numbers. No mutations are issued from this hook.
 */
export function useMerchantWorkspace() {
  const t = useMerchantT();
  const { locale } = usePlatformI18n();
  const invalidate = useInvalidateMerchantQueries();
  const merchantQuery = useMyMerchant();
  const merchant = merchantQuery.data ?? null;
  const hasMerchant = merchant !== null;
  const productsQuery = useProducts(hasMerchant);
  const invoicesQuery = useInvoices();
  const payoutsQuery = usePayouts(hasMerchant);

  const genericError =
    merchantErrorCode(merchantQuery.error ?? invoicesQuery.error) !== ""
      ? t("errors.generic")
      : null;

  return {
    t,
    locale,
    merchant,
    products: productsQuery.data ?? [],
    invoices: invoicesQuery.data ?? [],
    payouts: payoutsQuery.data ?? [],
    loading: merchantQuery.isPending,
    refreshing: merchantQuery.isFetching,
    loadError: Boolean(
      merchantQuery.error || productsQuery.error || invoicesQuery.error || payoutsQuery.error,
    ),
    genericError,
    refresh: () => {
      void invalidate();
    },
  };
}

export type MerchantWorkspaceModel = ReturnType<typeof useMerchantWorkspace>;
