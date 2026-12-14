"use client";
import type * as React from "react";
import { MerchantWorkspace } from "./components/merchant-workspace";
import { useMerchantData } from "./use-merchant-data";
import { useMerchantInvoices } from "./use-merchant-invoices";
import { useMerchantPayouts } from "./use-merchant-payouts";
import { useMerchantProducts } from "./use-merchant-products";
import { useMerchantProfile } from "./use-merchant-profile";

function MerchantScreen(): React.JSX.Element {
  const data = useMerchantData();
  const profile = useMerchantProfile();
  const products = useMerchantProducts();
  const invoices = useMerchantInvoices({
    merchant: data.merchant,
    currentUserId: data.currentUserId,
  });
  const payouts = useMerchantPayouts();
  return (
    <MerchantWorkspace
      data={data}
      profile={profile}
      products={products}
      invoices={invoices}
      payouts={payouts}
    />
  );
}

export function MerchantPage(): React.JSX.Element {
  return <MerchantScreen />;
}

/** `/merchant/products` renders the same workspace (products section). */
export function MerchantProductsPage(): React.JSX.Element {
  return <MerchantScreen />;
}
