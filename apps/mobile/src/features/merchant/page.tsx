"use client";
import type * as React from "react";
import { MerchantWorkspace } from "./components/merchant-workspace";
import { useMerchantWorkspace } from "./use-merchant-workspace";

export function MerchantPage(): React.JSX.Element {
  return <MerchantWorkspace {...useMerchantWorkspace()} />;
}

/** `/merchant/products` renders the same workspace (products section). */
export function MerchantProductsPage(): React.JSX.Element {
  return <MerchantPage />;
}
