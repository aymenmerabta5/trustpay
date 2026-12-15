"use client";
import { usePlatformI18n } from "@/lib/i18n";
import { useMerchantSession } from "./queries";
import { useMerchantData } from "./use-merchant-data";
import { useMerchantInvoices } from "./use-merchant-invoices";
import { useMerchantPayouts } from "./use-merchant-payouts";
import { useMerchantProducts } from "./use-merchant-products";
import { useMerchantProfile } from "./use-merchant-profile";
import { useMerchantT } from "./use-merchant-translations";

/**
 * Merchant workspace composition: remote data, onboarding/profile editing,
 * product CRUD, invoice lifecycle and payout requests.
 */
export function useMerchantWorkspace() {
  const t = useMerchantT();
  const { locale } = usePlatformI18n();
  const session = useMerchantSession();
  const data = useMerchantData();
  const profile = useMerchantProfile();
  const products = useMerchantProducts();
  const invoices = useMerchantInvoices({
    merchant: data.merchant,
    currentUserId: data.currentUserId,
  });
  const payouts = useMerchantPayouts();

  return {
    t,
    locale,
    signedIn: Boolean(session.data?.user),
    sessionPending: session.isPending,
    merchant: data.merchant,
    currentUserId: data.currentUserId,
    productList: data.products,
    invoiceList: data.invoices,
    payoutList: data.payouts,
    loading: data.loading,
    refreshing: data.refreshing,
    loadError: data.loadError,
    refresh: data.refresh,
    profile,
    products,
    invoices,
    payouts,
  };
}

export type MerchantWorkspaceModel = ReturnType<typeof useMerchantWorkspace>;
